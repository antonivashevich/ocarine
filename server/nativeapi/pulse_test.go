package nativeapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
	"github.com/navidrome/navidrome/server"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Pulse", func() {
	var ds model.DataStore
	var router http.Handler
	var listener, other model.User
	var ctx context.Context
	BeforeEach(func() {
		ctx = GinkgoT().Context()
		conf.Update(func(c *conf.Options) { c.EnableSharing = false })
		ds = persistence.New(db.Db())
		auth.Init(ctx, ds)
		listener = model.User{ID: "u1", UserName: "first", NewPassword: "password"}
		other = model.User{ID: "u2", UserName: "second", NewPassword: "password"}
		putUsers(ctx, ds, &listener, &other)
		router = server.JWTVerifier(newTestRouter(ds, nil, nil, nil))
	})
	call := func(method, path, body string) *httptest.ResponseRecorder {
		GinkgoHelper()
		req := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
		token, err := auth.CreateToken(&listener)
		Expect(err).NotTo(HaveOccurred())
		req.Header.Set(consts.UIAuthorizationHeader, "Bearer "+token)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	add := func(id, artist, genre string) {
		GinkgoHelper()
		Expect(ds.MediaFile().Put(ctx, &model.MediaFile{ID: id, Path: id + ".mp3", Title: id, ArtistID: artist, LibraryID: 1, Duration: 180, Tags: model.Tags{"genre": {genre}, "language": {"eng"}, "mood": {"Bright"}}})).To(Succeed())
	}
	mix := func(body string) []string {
		GinkgoHelper()
		w := call("POST", "/pulse/mix", body)
		Expect(w.Code).To(Equal(200), w.Body.String())
		var tracks model.MediaFiles
		Expect(json.Unmarshal(w.Body.Bytes(), &tracks)).To(Succeed())
		var ids []string
		for _, track := range tracks {
			ids = append(ids, track.ID)
		}
		return ids
	}
	history := func() []model.PulseEntry {
		GinkgoHelper()
		w := call("GET", "/pulse/history", "")
		Expect(w.Code).To(Equal(200))
		var entries []model.PulseEntry
		Expect(json.Unmarshal(w.Body.Bytes(), &entries)).To(Succeed())
		return entries
	}
	It("uses community favourites for cold starts without exposing who liked them", func() {
		Expect(mix("{}")).To(BeEmpty())
		add("a", "one", "Rock")
		add("b", "two", "Jazz")
		Expect(call("PUT", "/preference/song/b/like", "").Code).To(Equal(200))
		listener = other
		Expect(mix("{}")).To(Equal([]string{"b", "a"}))
		Expect(history()).To(BeEmpty())
		Expect(mix(`{"genres":["Rock"]}`)).To(Equal([]string{"a", "b"}))
		Expect(mix(`{"excludeArtists":["one"],"excludeGenres":["Jazz"]}`)).To(BeEmpty())
		Expect(mix(`{"genre":"rock","language":"eng","mood":"Bright"}`)).To(Equal([]string{"a"}))
		Expect(mix(`{"libraries":[999]}`)).To(BeEmpty())
		Expect(call("PUT", "/preference/song/a/dislike", "").Code).To(Equal(200))
		Expect(mix("{}")).To(Equal([]string{"b"}))
		Expect(call("PUT", "/pulse/a/start", "").Code).To(Equal(404))
		Expect(ds.User().SetUserLibraries(ctx, other.ID, nil)).To(Succeed())
		Expect(mix("{}")).To(BeEmpty())
		Expect(call("PUT", "/pulse/b/more", "").Code).To(Equal(404))
	})
	It("guards starts across sessions for one listener and allows manual play and expiry", func() {
		add("only", "one", "Jazz")
		Expect(mix("{}")).To(Equal([]string{"only"}))
		Expect(mix("{}")).To(Equal([]string{"only"}))
		Expect(call("PUT", "/pulse/only/start?session=x", "").Code).To(Equal(200))
		Expect(call("PUT", "/pulse/only/start?session=y", "").Code).To(Equal(409))
		Expect(mix("{}")).To(BeEmpty())
		Expect(call("GET", "/song/only", "").Code).To(Equal(200))
		Expect(call("PUT", "/pulse/only/early?session=x", "").Code).To(Equal(200))
		Expect(call("PUT", "/pulse/only/complete?session=x", "").Code).To(Equal(200))
		Expect(call("PUT", "/pulse/only/less", "").Code).To(Equal(200))
		Expect(history()).To(ConsistOf(And(HaveField("Feedback", -8), HaveField("Outcome", -4))))
		Expect(call("PUT", "/pulse/only/neutral", "").Code).To(Equal(200))
		Expect(history()).To(ConsistOf(HaveField("Feedback", 0)))
		owner := listener
		listener = other
		Expect(history()).To(BeEmpty())
		Expect(mix("{}")).To(Equal([]string{"only"}))
		listener = owner
		_, err := db.Db().ExecContext(ctx, "UPDATE pulse_play SET started=? WHERE user_id=?", time.Now().Add(-24*time.Hour).Unix(), listener.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(mix("{}")).To(Equal([]string{"only"}))
	})
	It("ranks feedback, enforces filters and keeps the familiar and discovery pools distinct", func() {
		add("saved", "one", "Rock")
		add("new", "two", "Jazz")
		Expect(call("PUT", "/collection/saved", "").Code).To(Equal(200))
		Expect(mix(`{"familiarity":0}`)).To(Equal([]string{"new", "saved"}))
		Expect(mix(`{"mode":"discovery"}`)).To(Equal([]string{"new"}))
		Expect(mix(`{"mode":"favourites"}`)).To(BeEmpty())
		Expect(mix(`{"queued":["new"]}`)).To(Equal([]string{"saved"}))
		Expect(call("PUT", "/collection/new", "").Code).To(Equal(200))
		Expect(call("PUT", "/pulse/new/more", "").Code).To(Equal(200))
		Expect(mix("{}")).To(Equal([]string{"new", "saved"}))
		Expect(call("PUT", "/pulse/new/less", "").Code).To(Equal(200))
		Expect(mix("{}")).To(Equal([]string{"saved", "new"}))
		Expect(call("POST", "/pulse/mix", `{"familiarity":101}`).Code).To(Equal(400))
	})
	It("keeps radio candidates in order and applies the same guard and exclusions", func() {
		add("a", "one", "Jazz")
		add("b", "two", "Rock")
		add("c", "three", "Pop")
		add("other", "four", "Rock")
		Expect(call("PUT", "/pulse/b/start?session=r", "").Code).To(Equal(200))
		Expect(mix(`{"candidates":[]}`)).To(BeEmpty())
		Expect(mix(`{"candidates":["c","b","a","c"]}`)).To(Equal([]string{"c", "a"}))
		Expect(mix(`{"candidates":["a","b"],"excludeGenres":["Jazz"]}`)).To(BeEmpty())
	})
	It("counts scrobbles rather than skipped starts for monthly favourites", func() {
		add("skipped", "one", "Jazz")
		add("played", "two", "Rock")
		now := time.Now().Unix()
		_, err := db.Db().ExecContext(ctx, "INSERT INTO pulse_play(user_id,track_id,started,session,outcome) VALUES(?, 'skipped',?,'r',-4)", listener.ID, now-90000)
		Expect(err).NotTo(HaveOccurred())
		_, err = db.Db().ExecContext(ctx, "INSERT INTO scrobbles(user_id,media_file_id,submission_time) VALUES(?, 'played',?)", listener.ID, now-85000)
		Expect(err).NotTo(HaveOccurred())
		Expect(mix(`{"mode":"monthly"}`)).To(Equal([]string{"played"}))
	})
	It("rejects malformed or unknown mix settings", func() {
		for _, body := range []string{"null", "{}{}", `{"mode":"other"}`, `{"activity":"bad"}`, `{"session":"` + strings.Repeat("x", 81) + `"}`} {
			Expect(call("POST", "/pulse/mix", body).Code).To(Equal(400), body)
		}
	})
	It("refills a full daily mix after a skip or loss of access", func() {
		for id := range strings.SplitSeq("abcdefghijklmnopqrstuvwxyz", "") {
			add(id, "one", "Jazz")
		}
		first := mix(`{"mode":"daily"}`)
		Expect(first).To(HaveLen(24))
		Expect(mix(`{"mode":"daily"}`)).To(Equal(first))
		blocked := first[0]
		next := mix(`{"mode":"daily","queued":["` + blocked + `"]}`)
		Expect(next).To(HaveLen(24))
		Expect(next).NotTo(ContainElement(blocked))
		Expect(mix(`{"mode":"daily","libraries":[999]}`)).To(BeEmpty())
		Expect(ds.User().SetUserLibraries(ctx, listener.ID, nil)).To(Succeed())
		Expect(mix(`{"mode":"daily"}`)).To(BeEmpty())
	})

	It("refreshes stale editions and rechecks access, dislikes and starts against the live library", func() {
		add("a", "one", "Jazz")
		add("b", "two", "Rock")
		first := mix(`{"mode":"daily"}`)
		Expect(first).To(ConsistOf("a", "b"))
		Expect(mix(`{"mode":"daily"}`)).To(Equal(first))
		Expect(call("PUT", "/pulse/a/start?session=x", "").Code).To(Equal(200))
		Expect(mix(`{"mode":"daily"}`)).To(Equal([]string{"b"}))
		Expect(call("PUT", "/preference/song/b/dislike", "").Code).To(Equal(200))
		Expect(mix(`{"mode":"daily"}`)).To(BeEmpty())
		add("fresh", "three", "Pop")
		_, err := db.Db().ExecContext(ctx, "UPDATE pulse_mix SET period=0 WHERE user_id=?", listener.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(ds.MediaFile().RefreshPulseMixes(ctx)).To(Succeed())
		var tracks string
		Expect(db.Db().QueryRowContext(ctx, "SELECT tracks FROM pulse_mix WHERE user_id=? AND period>0", listener.ID).Scan(&tracks)).To(Succeed())
		Expect(tracks).To(ContainSubstring("fresh"))
		Expect(tracks).NotTo(ContainSubstring(`"b"`))
		Expect(ds.User().SetUserLibraries(ctx, listener.ID, nil)).To(Succeed())
		Expect(mix(`{"mode":"daily"}`)).To(BeEmpty())
		Expect(history()).To(BeEmpty())
	})
	It("reduces similar recommendations after an explicit dislike", func() {
		add("disliked", "one", "Jazz")
		add("related", "one", "Rock")
		add("neutral", "two", "Pop")
		Expect(call("PUT", "/preference/song/related/like", "").Code).To(Equal(200))
		listener = other
		Expect(mix("{}")[0]).To(Equal("related"))
		Expect(call("PUT", "/preference/song/disliked/dislike", "").Code).To(Equal(200))
		Expect(mix("{}")).To(Equal([]string{"neutral", "related"}))
	})
	It("handles empty and one-track catalogs across every mode", func() {
		for _, mode := range []string{"daily", "morning", "evening", "focus", "workout", "repeats", "discovery", "hidden", "new", "nostalgia", "monthly", "surprise", "favourites"} {
			Expect(mix(`{"mode":"`+mode+`"}`)).To(BeEmpty(), mode)
		}
		add("only", "one", "Jazz")
		for _, mode := range []string{"daily", "morning", "evening", "focus", "workout", "discovery", "hidden", "new", "surprise"} {
			Expect(mix(`{"mode":"`+mode+`"}`)).To(Equal([]string{"only"}), mode)
		}
	})
})
