package persistence

import (
	"cmp"
	"context"
	"fmt"
	"reflect"
	"strings"
	"sync"

	"github.com/deluan/rest"
	"github.com/fatih/structs"
	. "github.com/navidrome/navidrome/db/sqlb"
	"github.com/navidrome/navidrome/log"
	"github.com/navidrome/navidrome/model"
)

type filterFunc = func(field SQL, value any) Sqlizer

func recommendedTracks(ctx context.Context, table SQL) Sqlizer {
	userID := loggedUser(ctx).ID
	return Expr(`CASE
		WHEN EXISTS (
			SELECT 1 FROM annotation a
			WHERE a.user_id = ? AND a.item_type = 'media_file' AND a.item_id = `+table+`.id
				AND (a.starred = 1 OR a.rating = 1)
		) THEN EXISTS (
			SELECT 1 FROM annotation a
			WHERE a.user_id = ? AND a.item_type = 'media_file' AND a.item_id = `+table+`.id
				AND a.rating = 1 AND a.starred = 0
		)
		WHEN EXISTS (
			SELECT 1 FROM annotation a
			WHERE a.user_id = ? AND a.item_type = 'album' AND a.item_id = `+table+`.album_id
				AND (a.starred = 1 OR a.rating = 1)
		) THEN EXISTS (
			SELECT 1 FROM annotation a
			WHERE a.user_id = ? AND a.item_type = 'album' AND a.item_id = `+table+`.album_id
				AND a.rating = 1 AND a.starred = 0
		)
		ELSE EXISTS (
			SELECT 1 FROM annotation a
			WHERE a.user_id = ? AND a.item_type = 'artist' AND a.rating = 1 AND a.starred = 0
				AND (
					a.item_id = `+table+`.artist_id
					OR a.item_id = `+table+`.album_artist_id
					OR a.item_id IN (
						SELECT mfa.artist_id FROM media_file_artists mfa
						WHERE mfa.media_file_id = `+table+`.id AND mfa.role IN ('artist','albumartist')
					)
				)
		)
	END = 0`, userID, userID, userID, userID, userID)
}

func (r *sqlRepository) parseRestFilters(ctx context.Context, options rest.QueryOptions) Sqlizer {
	if len(options.Filters) == 0 {
		return nil
	}
	filters := And{}
	for f, v := range options.Filters {
		// Ignore filters with empty values
		if v == "" {
			continue
		}
		f = strings.ToLower(f)
		if r.tableName == "album" && f == "followed" && v == "true" {
			filters = append(filters, Expr(`album.id IN (
				SELECT aa.album_id FROM album_artists aa JOIN release_follow rf ON rf.artist_id = aa.artist_id
				WHERE rf.user_id = ? AND aa.role = 'albumartist'
			)`, loggedUser(ctx).ID))
			continue
		}
		if r.tableName == "playlist" && f == "artist_id" {
			tracks := Select("pt.playlist_id").From("playlist_tracks pt").
				Join("media_file mf ON mf.id = pt.media_file_id").
				Where(Eq{"mf.missing": false}).
				Where(Or{Eq{"mf.artist_id": v}, Eq{"mf.album_artist_id": v},
					Expr("mf.id IN (SELECT media_file_id FROM media_file_artists WHERE artist_id = ? AND role IN ('artist','albumartist'))", v)})
			filters = append(filters, Expr("playlist.id IN (?)", r.applyLibraryFilter(ctx, tracks, "mf")))
			continue
		}
		if f == "recommended" && v == "true" {
			userID := loggedUser(ctx).ID
			switch r.tableName {
			case "media_file":
				filters = append(filters, recommendedTracks(ctx, "media_file"))
			case "artist":
				filters = append(filters, Expr(`artist.id NOT IN (
					SELECT item_id FROM annotation WHERE user_id = ? AND item_type = 'artist' AND rating = 1 AND starred = 0
				)`, userID))
			case "album":
				filters = append(filters, Expr(`CASE
					WHEN EXISTS (
						SELECT 1 FROM annotation a
						WHERE a.user_id = ? AND a.item_type = 'album' AND a.item_id = album.id
							AND (a.starred = 1 OR a.rating = 1)
					) THEN EXISTS (
						SELECT 1 FROM annotation a
						WHERE a.user_id = ? AND a.item_type = 'album' AND a.item_id = album.id
							AND a.rating = 1 AND a.starred = 0
					)
					ELSE EXISTS (
						SELECT 1 FROM annotation a
						JOIN album_artists aa ON aa.artist_id = a.item_id
						WHERE a.user_id = ? AND a.item_type = 'artist' AND a.rating = 1 AND a.starred = 0
							AND aa.album_id = album.id AND aa.role = 'albumartist'
					)
				END = 0`, userID, userID, userID))
			}
			continue
		}
		if f == "collected" && v == "true" {
			userID := loggedUser(ctx).ID
			switch r.tableName {
			case "media_file":
				filters = append(filters, Expr("media_file.id IN (SELECT media_file_id FROM personal_collection WHERE user_id = ?)", userID))
			case "album":
				filters = append(filters, Expr("album.id IN (SELECT mf.album_id FROM media_file mf JOIN personal_collection pc ON pc.media_file_id = mf.id WHERE pc.user_id = ?)", userID))
			case "artist":
				filters = append(filters, Expr(`artist.id IN (
					SELECT mfa.artist_id FROM media_file_artists mfa
					JOIN personal_collection pc ON pc.media_file_id = mfa.media_file_id
					WHERE pc.user_id = ? AND mfa.role IN ('artist', 'albumartist')
					UNION
					SELECT mf.artist_id FROM media_file mf
					JOIN personal_collection pc ON pc.media_file_id = mf.id
					WHERE pc.user_id = ?
					UNION
					SELECT mf.album_artist_id FROM media_file mf
					JOIN personal_collection pc ON pc.media_file_id = mf.id
					WHERE pc.user_id = ?
				)`, userID, userID, userID))
			}
			continue
		}
		col, err := Ident(f)
		// Look for a custom filter function. Configured tag names need not be identifiers, and their
		// filters don't use col.
		if ff, ok := r.filterMappings[f]; ok {
			if filter := ff(col, v); filter != nil {
				filters = append(filters, filter)
			}
			continue
		}
		if err != nil {
			log.Warn(ctx, "Ignoring invalid filter", "filter", f, "table", r.tableName)
			continue
		}
		// Ignore invalid filters (not based on a field or filter function)
		if r.isFieldWhiteListed != nil && !r.isFieldWhiteListed(f) {
			log.Warn(ctx, "Ignoring filter not whitelisted", "filter", f, "table", r.tableName)
			continue
		}
		// For fields ending in "id", use an exact match
		if strings.HasSuffix(f, "id") {
			filters = append(filters, eqFilter(col, v))
			continue
		}
		// Default to a "starts with" filter
		filters = append(filters, Like{col: fmt.Sprintf("%s%%", v)})
	}
	return filters
}

func (r *sqlRepository) parseRestOptions(ctx context.Context, options ...rest.QueryOptions) model.QueryOptions {
	qo := model.QueryOptions{}
	if len(options) > 0 {
		qo.Sort, qo.Order = r.sanitizeSort(ctx, options[0].Sort, options[0].Order)
		qo.Max = options[0].Max
		qo.Offset = options[0].Offset
		if seed, ok := options[0].Filters["seed"].(string); ok {
			qo.Seed = seed
			delete(options[0].Filters, "seed")
		}
		qo.Filters = r.parseRestFilters(ctx, options[0])
	}
	return qo
}

func (r sqlRepository) sanitizeSort(ctx context.Context, sort, order string) (string, string) {
	if sort != "" {
		sort = toSnakeCase(sort)
		// Validate only: buildSortOrder resolves the mapping later, and mapping here as well would
		// feed sortMapping its own output.
		if _, _, known := r.lookupSortMapping(sort); !known && !r.isFieldWhiteListed(sort) {
			log.Warn(ctx, "Ignoring sort not whitelisted", "sort", sort, "table", r.tableName)
			sort = ""
		}
	}
	if order != "" {
		order = strings.ToLower(order)
		if order != "desc" {
			order = "asc"
		}
	}
	return sort, order
}

func eqFilter(field SQL, value any) Sqlizer {
	return Eq{field: value}
}

func startsWithFilter(field SQL) filterFunc {
	return func(_ SQL, value any) Sqlizer {
		return Like{field: fmt.Sprintf("%s%%", value)}
	}
}

func containsFilter(field SQL) filterFunc {
	return func(_ SQL, value any) Sqlizer {
		return Like{field: fmt.Sprintf("%%%s%%", value)}
	}
}

func booleanFilter(field SQL, value any) Sqlizer {
	v := strings.ToLower(value.(string))
	return Eq{field: v == "true"}
}

func fullTextFilter(tableName SQL, mbidFields ...SQL) filterFunc {
	return func(_ SQL, value any) Sqlizer {
		v := strings.ToLower(value.(string))
		return cmp.Or[Sqlizer](
			mbidExpr(tableName, v, mbidFields...),
			getSearchStrategy(tableName, v),
		)
	}
}

func substringFilter(field SQL, value any) Sqlizer {
	parts := strings.Fields(value.(string))
	filters := And{}
	for _, part := range parts {
		filters = append(filters, Like{field: "%" + part + "%"})
	}
	return filters
}

func idFilter(tableName SQL) filterFunc {
	return func(_ SQL, value any) Sqlizer { return Eq{tableName + ".id": value} }
}

func invalidFilter(field SQL, value any) Sqlizer {
	log.Warn("Invalid filter", "fieldName", field, "value", value)
	return Eq{"1": "0"}
}

var (
	whiteList = map[string]map[string]struct{}{}
	mutex     sync.RWMutex
)

func registerModelWhiteList(instance any) fieldWhiteListedFunc {
	name := reflect.TypeOf(instance).String()
	registerFieldWhiteList(name, instance)
	return getFieldWhiteListedFunc(name)
}

func registerFieldWhiteList(name string, instance any) {
	mutex.Lock()
	defer mutex.Unlock()
	if whiteList[name] != nil {
		return
	}
	m := structs.Map(instance)
	whiteList[name] = map[string]struct{}{}
	for k := range m {
		whiteList[name][toSnakeCase(k)] = struct{}{}
	}
	ma := structs.Map(model.Annotations{})
	for k := range ma {
		whiteList[name][toSnakeCase(k)] = struct{}{}
	}
}

type fieldWhiteListedFunc func(field string) bool

func getFieldWhiteListedFunc(tableName string) fieldWhiteListedFunc {
	return func(field string) bool {
		mutex.RLock()
		defer mutex.RUnlock()
		if _, ok := whiteList[tableName]; !ok {
			return false
		}
		_, ok := whiteList[tableName][field]
		return ok
	}
}
