package nativeapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"

	"github.com/deluan/rest"
	"github.com/go-chi/chi/v5"
	"github.com/navidrome/navidrome/model"
)

func pulseResponse(w http.ResponseWriter, data any, err error) {
	switch {
	case errors.Is(err, model.ErrNotFound):
		http.Error(w, "Not found", http.StatusNotFound)
	case errors.Is(err, model.ErrPulseRepeat):
		http.Error(w, err.Error(), http.StatusConflict)
	case err != nil:
		http.Error(w, "Pulse unavailable", http.StatusInternalServerError)
	default:
		_ = rest.RespondWithJSON(w, http.StatusOK, data)
	}
}

func (api *Router) pulseMix(w http.ResponseWriter, r *http.Request) {
	var opts *model.PulseOptions
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768))
	if decoder.Decode(&opts) != nil || opts == nil || decoder.Decode(new(any)) != io.EOF ||
		len(opts.Session) > 80 || !slices.Contains([]string{"", "focus", "workout"}, opts.Activity) ||
		!slices.Contains([]string{"", "pulse", "daily", "morning", "evening", "focus", "workout", "discovery", "favourites", "nostalgia", "surprise", "repeats", "new", "hidden", "monthly"}, opts.Mode) ||
		len(opts.Candidates) > 101 ||
		(opts.Familiarity != nil && (*opts.Familiarity < 0 || *opts.Familiarity > 100)) ||
		len(opts.Libraries)+len(opts.Queued)+len(opts.ExcludeArtists)+len(opts.ExcludeGenres)+len(opts.Artists)+len(opts.Genres) > 500 {
		http.Error(w, "Invalid mix settings", http.StatusBadRequest)
		return
	}
	songs, err := api.ds.MediaFile().PulseMix(r.Context(), *opts)
	pulseResponse(w, songs, err)
}

func (api *Router) pulseHistory(w http.ResponseWriter, r *http.Request) {
	history, err := api.ds.MediaFile().PulseHistory(r.Context())
	pulseResponse(w, history, err)
}

func (api *Router) pulseEvent(w http.ResponseWriter, r *http.Request) {
	id, action := chi.URLParam(r, "id"), chi.URLParam(r, "action")
	session := r.URL.Query().Get("session")
	switch action {
	case "start", "complete", "early", "late", "more", "less", "neutral":
	default:
		http.Error(w, "Invalid feedback", http.StatusBadRequest)
		return
	}
	if len(session) > 80 {
		http.Error(w, "Invalid session", http.StatusBadRequest)
		return
	}
	err := api.ds.MediaFile().PulseEvent(r.Context(), id, action, session)
	pulseResponse(w, map[string]string{"id": id, "action": action}, err)
}
