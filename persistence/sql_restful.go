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
	return Expr(table+`.id NOT IN (
		WITH disliked AS (
			SELECT item_type, item_id FROM annotation WHERE user_id = ? AND rating = 1 AND starred = 0
		)
		SELECT item_id FROM disliked WHERE item_type = 'media_file'
		UNION ALL SELECT id FROM media_file WHERE album_id IN (SELECT item_id FROM disliked WHERE item_type = 'album')
		UNION ALL SELECT id FROM media_file WHERE artist_id IN (SELECT item_id FROM disliked WHERE item_type = 'artist')
			OR album_artist_id IN (SELECT item_id FROM disliked WHERE item_type = 'artist')
		UNION ALL SELECT media_file_id FROM media_file_artists WHERE role IN ('artist','albumartist')
			AND artist_id IN (SELECT item_id FROM disliked WHERE item_type = 'artist')
	)`, loggedUser(ctx).ID)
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
		if f == "recommended" && v == "true" {
			switch r.tableName {
			case "media_file":
				filters = append(filters, recommendedTracks(ctx, "media_file"))
			case "artist":
				filters = append(filters, Expr(`artist.id NOT IN (
					SELECT item_id FROM annotation WHERE user_id = ? AND item_type = 'artist' AND rating = 1 AND starred = 0
				)`, loggedUser(ctx).ID))
			case "album":
				filters = append(filters, Expr(`album.id NOT IN (
					WITH disliked AS (
						SELECT item_type, item_id FROM annotation WHERE user_id = ? AND rating = 1 AND starred = 0
					)
					SELECT item_id FROM disliked WHERE item_type = 'album'
					UNION ALL SELECT album_id FROM album_artists WHERE role = 'albumartist'
						AND artist_id IN (SELECT item_id FROM disliked WHERE item_type = 'artist')
				)`, loggedUser(ctx).ID))
			}
			continue
		}
		if r.tableName == "media_file" && f == "collected" {
			if v == "true" {
				filters = append(filters, Expr("media_file.id IN (SELECT media_file_id FROM personal_collection WHERE user_id = ?)", loggedUser(ctx).ID))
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
