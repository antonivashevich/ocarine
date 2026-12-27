package model

import (
	"context"
	"errors"
)

var ErrPulseRepeat = errors.New("track already played in Pulse within 24 hours")

type PulseOptions struct {
	Candidates     []string `json:"candidates"`
	Artists        []string `json:"artists"`
	Genres         []string `json:"genres"`
	ExcludeArtists []string `json:"excludeArtists"`
	ExcludeGenres  []string `json:"excludeGenres"`
	Libraries      []int    `json:"libraries"`
	Queued         []string `json:"queued"`
	Genre          string   `json:"genre"`
	Mood           string   `json:"mood"`
	Language       string   `json:"language"`
	Activity       string   `json:"activity"`
	Mode           string   `json:"mode"`
	Seed           string   `json:"seed"`
	Session        string   `json:"session"`
	Familiarity    *int     `json:"familiarity"`
}

type PulseEntry struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Artist   string `json:"artist"`
	Started  int64  `json:"started"`
	Feedback int    `json:"feedback"`
	Outcome  int    `json:"outcome"`
}

type PulseRepository interface {
	RefreshPulseMixes(ctx context.Context) error
	PulseMix(ctx context.Context, options PulseOptions) (MediaFiles, error)
	PulseHistory(ctx context.Context) ([]PulseEntry, error)
	PulseEvent(ctx context.Context, id, action, session string) error
}
