package persistence

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	. "github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/model/request"
)

func pulsePeriod(mode string, now time.Time) int64 {
	y, m, d := now.Date()
	switch mode {
	case "monthly":
		d = 1
	case "discovery", "new", "nostalgia", "hidden":
		d -= (int(now.Weekday()) + 6) % 7
	case "daily", "repeats", "morning", "evening", "focus", "workout":
	default:
		return 0
	}
	return time.Date(y, m, d, 0, 0, 0, 0, now.Location()).Unix()
}

// scheduledPulse catches up after downtime and limits background work to modes listeners use.
func (r *mediaFileRepository) scheduledPulse(ctx context.Context, mode string, period int64, now time.Time) (string, error) {
	user := loggedUser(ctx).ID
	var saved struct{ Tracks string }
	err := r.queryOne(ctx, Select("tracks").From("pulse_mix").Where(Eq{"user_id": user, "mode": mode, "period": period}), &saved)
	if err == nil {
		return saved.Tracks, nil
	}
	if !errors.Is(err, model.ErrNotFound) {
		return "", err
	}
	ids, err := r.rankPulse(ctx, r.pulseTracks(ctx), model.PulseOptions{Mode: mode}, now)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(ids)
	if err != nil {
		return "", err
	}
	_, err = r.executeSQL(ctx, Insert("pulse_mix").Columns("user_id", "mode", "period", "tracks").Values(user, mode, period, string(raw)).
		Suffix("ON CONFLICT(user_id,mode) DO UPDATE SET period=excluded.period,tracks=excluded.tracks WHERE excluded.period>pulse_mix.period"))
	return string(raw), err
}

func (r *mediaFileRepository) RefreshPulseMixes(ctx context.Context) error {
	var mixes []struct {
		ID     string
		Admin  bool
		Mode   string
		Period int64
	}
	err := r.queryAll(ctx, Select("u.id", "u.is_admin AS admin", "m.mode", "m.period").From("pulse_mix m").Join("user u ON u.id=m.user_id"), &mixes)
	if err != nil {
		return err
	}
	now := time.Now()
	var failures []error
	for _, mix := range mixes {
		if err := ctx.Err(); err != nil {
			return err
		}
		period := pulsePeriod(mix.Mode, now)
		if period <= mix.Period {
			continue
		}
		listener := request.WithUser(ctx, model.User{ID: mix.ID, IsAdmin: mix.Admin})
		if _, err := r.scheduledPulse(listener, mix.Mode, period, now); err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}
