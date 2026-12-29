package persistence

import (
	"context"
	"encoding/json"
	"slices"
	"time"

	. "github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/model"
)

func (r *mediaFileRepository) pulseTracks(ctx context.Context) SelectBuilder {
	return r.applyLibraryFilter(ctx, Select().From("media_file")).
		Where(Eq{"media_file.missing": false}).
		Where(Expr("media_file.duration > 0 AND media_file.path <> ''")).
		Where(recommendedTracks(ctx, "media_file"))
}

func (r *mediaFileRepository) PulseEvent(ctx context.Context, id, action, session string) error {
	user := loggedUser(ctx).ID
	if user == "" || user == invalidUserId {
		return model.ErrNotFound
	}
	now := time.Now().Unix()
	if action == "start" {
		eligible := r.pulseTracks(ctx).Where(Eq{"media_file.id": id})
		query := eligible.Column(Expr("?", user)).Columns("media_file.id").Column(Expr("?", now)).Column(Expr("?", session)).
			Where(Expr("NOT EXISTS (SELECT 1 FROM pulse_play WHERE user_id = ? AND track_id = media_file.id AND started > ?)", user, now-86400))
		count, err := r.executeSQL(ctx, Insert("pulse_play").Columns("user_id", "track_id", "started", "session").Select(query))
		if err != nil || count > 0 {
			return err
		}
		if n, err := r.count(ctx, eligible); err != nil {
			return err
		} else if n == 0 {
			return model.ErrNotFound
		}
		return model.ErrPulseRepeat
	}
	if _, err := r.Get(ctx, id); err != nil {
		return err
	}
	key := Eq{"user_id": user, "track_id": id}
	var query Sqlizer
	switch action {
	case "neutral":
		query = Delete("pulse_feedback").Where(key)
	case "more", "less":
		weight := 8
		if action == "less" {
			weight = -8
		}
		query = Insert("pulse_feedback").Columns("user_id", "track_id", "weight").Values(user, id, weight).
			Suffix("ON CONFLICT(user_id,track_id) DO UPDATE SET weight=excluded.weight")
	case "early", "late", "complete":
		score := map[string]int{"early": -4, "late": -1, "complete": 2}[action]
		query = Update("pulse_play").Set("outcome", score).Where(key).
			Where(Eq{"session": session, "outcome": 0}).Where(Expr("started > ?", now-86400))
	default:
		return model.ErrNotFound
	}
	_, err := r.executeSQL(ctx, query)
	return err
}

func (r *mediaFileRepository) PulseHistory(ctx context.Context) ([]model.PulseEntry, error) {
	history := []model.PulseEntry{}
	query := Select("media_file.id", "media_file.title", "media_file.artist", "p.started", "p.outcome", "coalesce(f.weight,0) as feedback").
		From("pulse_play p").Join("media_file ON media_file.id=p.track_id").
		LeftJoin("pulse_feedback f ON f.track_id=p.track_id AND f.user_id=p.user_id").
		Where(Eq{"p.user_id": loggedUser(ctx).ID}).OrderBy("p.started DESC", "p.track_id").Limit(100)
	err := r.queryAll(ctx, r.applyLibraryFilter(ctx, query), &history)
	return history, err
}

func (r *mediaFileRepository) PulseMix(ctx context.Context, opts model.PulseOptions) (model.MediaFiles, error) {
	user := loggedUser(ctx).ID
	if user == "" || user == invalidUserId {
		return nil, model.ErrNotFound
	}
	now := time.Now()
	query := r.pulseTracks(ctx).
		Where(Expr("NOT EXISTS (SELECT 1 FROM pulse_play WHERE user_id=? AND track_id=media_file.id AND started>?)", user, now.Unix()-86400))
	if len(opts.Libraries) > 0 {
		query = query.Where(Eq{"media_file.library_id": opts.Libraries})
	}
	if len(opts.Queued) > 0 {
		query = query.Where(NotEq{"media_file.id": opts.Queued})
	}
	if len(opts.ExcludeArtists) > 0 {
		artists := Select("media_file_id").From("media_file_artists").Where(Eq{"artist_id": opts.ExcludeArtists, "role": []string{"artist", "albumartist"}})
		query = query.Where(NotEq{"media_file.artist_id": opts.ExcludeArtists, "media_file.album_artist_id": opts.ExcludeArtists}).
			Where(Expr("media_file.id NOT IN (?)", artists))
	}
	if len(opts.ExcludeGenres) > 0 {
		genres := Select("1").From("json_each(media_file.tags,'$.genre') g").Where(Eq{"g.value->>'value' COLLATE NOCASE": opts.ExcludeGenres})
		query = query.Where(Expr("NOT EXISTS (?)", genres))
	}
	for tag, value := range map[string]string{"genre": opts.Genre, "mood": opts.Mood, "language": opts.Language} {
		if value != "" {
			query = query.Where(Expr("EXISTS (SELECT 1 FROM json_each(media_file.tags, ?) g WHERE g.value->>'value' = ? COLLATE NOCASE)", "$."+tag, value))
		}
	}
	if opts.Seed != "" {
		seed, err := r.Get(ctx, opts.Seed)
		if err != nil {
			return nil, err
		}
		opts.Artists = append(opts.Artists, seed.ArtistID)
		opts.Genres = append(opts.Genres, seed.Tags["genre"]...)
		query = query.Where(NotEq{"media_file.id": seed.ID})
	}
	var ids []string
	var err error
	if opts.Candidates != nil {
		if len(opts.Candidates) == 0 {
			return model.MediaFiles{}, nil
		}
		var allowed []string
		err = r.queryAllSlice(ctx, query.Columns("media_file.id").Where(Eq{"media_file.id": opts.Candidates}), &allowed)
		for _, id := range opts.Candidates {
			if slices.Contains(allowed, id) && !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	} else {
		if period := pulsePeriod(opts.Mode, now); period != 0 {
			tracks, e := r.scheduledPulse(ctx, opts.Mode, period, now)
			if e != nil {
				return nil, e
			}
			if len(opts.Artists)+len(opts.Genres) == 0 && opts.Activity == "" {
				query = query.LeftJoin("json_each(?) scheduled ON scheduled.value=media_file.id", tracks).OrderBy("scheduled.key IS NULL", "scheduled.key")
				// Check a complete edition against today's filters before ranking the entire library.
				var saved []string
				if err := json.Unmarshal([]byte(tracks), &saved); err != nil {
					return nil, err
				}
				if len(saved) == 24 && (opts.Familiarity == nil || *opts.Familiarity == 70) {
					ids, err = r.rankPulse(ctx, query.Where(Eq{"media_file.id": saved}), opts, now)
					if err != nil {
						return nil, err
					}
				}
			}
		}
		if len(ids) < 24 {
			ids, err = r.rankPulse(ctx, query, opts, now)
		}
	}
	if err != nil || len(ids) == 0 {
		return model.MediaFiles{}, err
	}
	songs, err := r.GetAll(ctx, model.QueryOptions{Filters: Eq{"media_file.id": ids}})
	slices.SortFunc(songs, func(a, b model.MediaFile) int {
		return slices.Index(ids, a.ID) - slices.Index(ids, b.ID)
	})
	return songs, err
}

func (r *mediaFileRepository) rankPulse(ctx context.Context, query SelectBuilder, opts model.PulseOptions, now time.Time) ([]string, error) {
	user := loggedUser(ctx).ID
	recent := now.Add(-30 * 24 * time.Hour).Unix()
	artists := Or{Eq{"media_file.artist_id": opts.Artists}, Eq{"media_file.album_artist_id": opts.Artists}}
	genres := Select("1").From("json_each(media_file.tags,'$.genre') g").Where(Eq{"g.value->>'value' COLLATE NOCASE": opts.Genres})
	query = query.Columns("media_file.id").
		LeftJoin("annotation a ON a.item_type='media_file' AND a.item_id=media_file.id AND a.user_id=?", user).
		LeftJoin("pulse_feedback f ON f.track_id=media_file.id AND f.user_id=?", user).
		LeftJoin(`(SELECT item_id,count(*) AS likes FROM annotation WHERE item_type='media_file' AND starred=1 AND user_id<>? GROUP BY item_id) community ON community.item_id=media_file.id`, user).
		LeftJoin(`(SELECT m.artist_id, sum(p.outcome) AS lifetime,
			sum(CASE WHEN p.started>=? THEN p.outcome ELSE 0 END) AS recent,
			sum(CASE WHEN p.session=? AND p.started>=? THEN p.outcome ELSE 0 END) AS current_session,
			sum(CASE WHEN p.started/14400%6=? THEN p.outcome ELSE 0 END) AS time_band
			FROM pulse_play p JOIN media_file m ON m.id=p.track_id WHERE p.user_id=? GROUP BY m.artist_id) taste
			ON taste.artist_id=media_file.artist_id`, recent, opts.Session, now.Unix()-14400, now.Unix()/14400%6, user).
		LeftJoin(`(SELECT DISTINCT m.artist_id FROM annotation d JOIN media_file m ON m.id=d.item_id
            WHERE d.user_id=? AND d.item_type='media_file' AND d.rating=1 AND d.starred=0 AND m.artist_id<>'') disliked ON disliked.artist_id=media_file.artist_id`, user).
		LeftJoin(`(SELECT m.artist_id,sum(f.weight) AS weight FROM pulse_feedback f JOIN media_file m ON m.id=f.track_id
			WHERE f.user_id=? GROUP BY m.artist_id) affinity ON affinity.artist_id=media_file.artist_id`, user).
		Column(Expr(`(coalesce(a.play_count,0)>0 OR coalesce(a.starred,0)=1 OR
			EXISTS (SELECT 1 FROM personal_collection WHERE user_id=? AND media_file_id=media_file.id) OR
			EXISTS (SELECT 1 FROM pulse_play WHERE user_id=? AND track_id=media_file.id)) AS familiar`, user, user)).
		Column(Expr(`10*(coalesce(a.starred,0) OR EXISTS(SELECT 1 FROM personal_collection_reason WHERE user_id=? AND media_file_id=media_file.id
			AND reason IN ('album_like','artist_like'))) + coalesce(f.weight,0) +
			6*EXISTS(SELECT 1 FROM personal_collection_reason WHERE user_id=? AND media_file_id=media_file.id AND reason='manual') +
			5*(media_file.id IN (SELECT pt.media_file_id FROM playlist_tracks pt JOIN playlist pl ON pl.id=pt.playlist_id WHERE pl.owner_id=?)) +
			4*max(coalesce(a.play_count,0)-1,0) + coalesce(community.likes,0) +
			coalesce(0.5*taste.lifetime+0.3*taste.recent+0.2*taste.current_session+0.1*taste.time_band,0) +
			0.5*coalesce(affinity.weight,0) - 4*(disliked.artist_id IS NOT NULL) +
			8*(?) + 5*EXISTS(?) + CASE WHEN media_file.bpm>=115 AND ?='workout' THEN 5
			WHEN media_file.bpm BETWEEN 50 AND 100 AND ?='focus' THEN 5 ELSE 0 END AS score`,
			user, user, user, artists, genres, opts.Activity, opts.Activity))
	ratio := 70
	if opts.Familiarity != nil {
		ratio = *opts.Familiarity
	}
	switch opts.Mode {
	case "morning", "workout":
		query = query.OrderBy("media_file.bpm>=115 DESC")
	case "focus", "evening":
		query = query.OrderBy("media_file.bpm BETWEEN 50 AND 100 DESC")
	case "discovery":
		query = query.Where(Expr("NOT familiar"))
	case "favourites":
		query = query.Where(Eq{"a.starred": true})
	case "nostalgia":
		query = query.Where(Expr("a.play_count>0 AND unixepoch(a.play_date)<?", recent)).OrderBy("a.play_date")
	case "surprise":
		query = query.OrderBy("random()")
	case "repeats":
		query = query.Where(Expr("a.play_count>1")).OrderBy("a.play_count DESC")
	case "new":
		query = query.OrderBy("media_file.release_year DESC", "media_file.year DESC", "media_file.created_at DESC")
	case "hidden":
		query = query.Where(Expr("NOT familiar AND coalesce(community.likes,0)=0"))
	case "monthly":
		query = query.Join(`(SELECT media_file_id, count(*) AS listens FROM scrobbles WHERE user_id=? AND submission_time>=? GROUP BY media_file_id) month ON month.media_file_id=media_file.id`, user, recent).OrderBy("month.listens DESC")
		var rows []struct {
			ID       string
			Familiar bool
			Score    float64
		}
		err := r.queryAll(ctx, query.OrderBy("score DESC", "media_file.id").Limit(24), &rows)
		var ids []string
		for _, row := range rows {
			ids = append(ids, row.ID)
		}
		return ids, err
	}
	query = query.OrderBy("score DESC", "random()").Limit(24)
	var pools [2][]string
	for i := range pools {
		var rows []struct {
			ID       string
			Familiar bool
			Score    float64
		}
		if err := r.queryAll(ctx, query.Where(Eq{"familiar": i}), &rows); err != nil {
			return nil, err
		}
		for _, row := range rows {
			pools[i] = append(pools[i], row.ID)
		}
	}
	return blendPulse(pools[1], pools[0], ratio), nil
}

func blendPulse(familiar, discovery []string, ratio int) []string {
	var ids []string
	used := 0
	for len(ids) < 24 && len(familiar)+len(discovery) > 0 {
		target := ((len(ids)+1)*ratio + 50) / 100
		if len(discovery) == 0 || (len(familiar) > 0 && used < target) {
			ids = append(ids, familiar[0])
			familiar = familiar[1:]
			used++
		} else {
			ids = append(ids, discovery[0])
			discovery = discovery[1:]
		}
	}
	return ids
}
