package nativeapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"time"

	"github.com/deluan/rest"
	"github.com/navidrome/navidrome/conf"
	"github.com/navidrome/navidrome/consts"
	"github.com/navidrome/navidrome/core/auth"
	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
	"github.com/navidrome/navidrome/persistence/persistencetest"
	"github.com/navidrome/navidrome/server"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

type failingMediaFileReads struct{ model.MediaFileRepository }

var errMediaFileReads = errors.New("db unavailable")

func (failingMediaFileReads) Count(context.Context, ...rest.QueryOptions) (int64, error) {
	return 0, errMediaFileReads
}

func (failingMediaFileReads) ReadAll(context.Context, ...rest.QueryOptions) ([]model.MediaFile, error) {
	return nil, errMediaFileReads
}

func (failingMediaFileReads) Read(context.Context, string) (*model.MediaFile, error) {
	return nil, errMediaFileReads
}

var _ = Describe("Song Endpoints", func() {
	var (
		ctx       context.Context
		router    http.Handler
		ds        model.DataStore
		w         *httptest.ResponseRecorder
		testUser  model.User
		testSongs model.MediaFiles
	)

	useFailingMediaFiles := func() {
		router = server.JWTVerifier(newTestRouter(persistencetest.Stub(ds, persistencetest.Repos{
			MediaFile: func(r model.MediaFileRepository) model.MediaFileRepository { return failingMediaFileReads{r} },
		}), nil, nil, nil))
	}

	BeforeEach(func() {
		ctx = GinkgoT().Context()
		conf.Update(func(c *conf.Options) {
			c.EnableSharing = false
			c.SessionTimeout = time.Minute
		})

		ds = persistence.New(db.Db())
		auth.Init(ctx, ds)

		// Create test user
		testUser = model.User{
			ID:          "user-1",
			UserName:    "testuser",
			Name:        "Test User",
			IsAdmin:     false,
			NewPassword: "testpass",
		}
		putUsers(ctx, ds, &testUser)

		// Create test songs
		testSongs = model.MediaFiles{
			{
				ID:         "song-1",
				LibraryID:  model.DefaultLibraryID,
				Title:      "Test Song 1",
				OrderTitle: "test song 1",
				Artist:     "Test Artist 1",
				Album:      "Test Album 1",
				AlbumID:    "album-1",
				ArtistID:   "artist-1",
				Duration:   180.5,
				BitRate:    320,
				Path:       "/music/song1.mp3",
				Suffix:     "mp3",
				Size:       5242880,
				CreatedAt:  time.Now(),
				UpdatedAt:  time.Now(),
			},
			{
				ID:         "song-2",
				LibraryID:  model.DefaultLibraryID,
				Title:      "Test Song 2",
				OrderTitle: "test song 2",
				Artist:     "Test Artist 2",
				Album:      "Test Album 2",
				AlbumID:    "album-2",
				ArtistID:   "artist-2",
				Duration:   240.0,
				BitRate:    256,
				Path:       "/music/song2.mp3",
				Suffix:     "mp3",
				Size:       7340032,
				CreatedAt:  time.Now(),
				UpdatedAt:  time.Now(),
			},
		}
		for i := range testSongs {
			Expect(ds.MediaFile().Put(ctx, &testSongs[i])).To(Succeed())
		}

		router = server.JWTVerifier(newTestRouter(ds, nil, nil, nil))
		w = httptest.NewRecorder()
	})

	// Helper function to create unauthenticated request
	createUnauthenticatedRequest := func(method, path string, body []byte) *http.Request {
		var req *http.Request
		if body != nil {
			req = httptest.NewRequestWithContext(ctx, method, path, bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
		} else {
			req = httptest.NewRequestWithContext(ctx, method, path, nil)
		}
		return req
	}

	// Helper function to create authenticated request with JWT token
	createAuthenticatedRequest := func(method, path string, body []byte) *http.Request {
		req := createUnauthenticatedRequest(method, path, body)

		// Create JWT token for the test user
		token, err := auth.CreateToken(&testUser)
		Expect(err).ToNot(HaveOccurred())

		// Add JWT token to Authorization header
		req.Header.Set(consts.UIAuthorizationHeader, "Bearer "+token)

		return req
	}

	Describe("Personal collection", func() {
		call := func(method, path string) *httptest.ResponseRecorder {
			out := httptest.NewRecorder()
			router.ServeHTTP(out, createAuthenticatedRequest(method, path, nil))
			return out
		}
		list := func(path string) model.MediaFiles {
			out := call("GET", path)
			Expect(out.Code).To(Equal(200))
			var songs model.MediaFiles
			Expect(json.Unmarshal(out.Body.Bytes(), &songs)).To(Succeed())
			return songs
		}
		putArtist := func() {
			GinkgoHelper()
			Expect(ds.Artist().Put(ctx, &model.Artist{ID: "artist-1", Name: "One"})).To(Succeed())
			_, err := db.Db().ExecContext(ctx, "INSERT INTO library_artist (artist_id, library_id, stats) VALUES (?, ?, ?)", "artist-1", model.DefaultLibraryID, "{}")
			Expect(err).NotTo(HaveOccurred())
		}
		albums := func(path string) model.Albums {
			GinkgoHelper()
			out := call("GET", path)
			Expect(out.Code).To(Equal(200))
			var result model.Albums
			Expect(json.Unmarshal(out.Body.Bytes(), &result)).To(Succeed())
			return result
		}
		It("rolls back manual reasons if membership cannot be written", func() {
			_, err := db.Db().ExecContext(ctx, "CREATE TRIGGER fail_save BEFORE INSERT ON personal_collection BEGIN SELECT RAISE(ABORT, 'failed save'); END")
			Expect(err).NotTo(HaveOccurred())
			DeferCleanup(func(cleanupCtx SpecContext) {
				_, err := db.Db().ExecContext(cleanupCtx, "DROP TRIGGER IF EXISTS fail_save")
				Expect(err).NotTo(HaveOccurred())
			})
			Expect(call("PUT", "/collection/song-1").Code).To(Equal(500))
			Expect(list("/song?id=song-1")).To(ConsistOf(HaveField("CollectionReasons", BeEmpty())))
		})
		It("follows releases independently of likes and only for the current listener", func() {
			putArtist()
			Expect(ds.Album().Put(ctx, &model.Album{ID: "album-1", Name: "One", LibraryID: model.DefaultLibraryID, Participants: model.Participants{model.RoleAlbumArtist: {{ID: "artist-1", Name: "One"}}}})).To(Succeed())
			Expect(albums("/album?followed=true")).To(BeEmpty())
			Expect(call("PUT", "/release-follow/artist-1").Code).To(Equal(200))
			Expect(albums("/album?followed=true")).To(ConsistOf(HaveField("ID", "album-1")))
			Expect(list("/song?collected=true")).To(BeEmpty())
			owner := testUser
			testUser = model.User{ID: "other", UserName: "other", Name: "Other", NewPassword: "password"}
			putUsers(ctx, ds, &testUser)
			Expect(albums("/album?followed=true")).To(BeEmpty())
			testUser = owner
			Expect(call("DELETE", "/release-follow/artist-1").Code).To(Equal(200))
			Expect(albums("/album?followed=true")).To(BeEmpty())
			Expect(ds.User().SetUserLibraries(ctx, testUser.ID, nil)).To(Succeed())
			Expect(call("PUT", "/release-follow/artist-1").Code).To(Equal(404))
		})
		It("collects liked songs and only filters disliked songs from the current user's recommendations", func() {
			Expect(call("PUT", "/preference/song/song-1/like").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(And(HaveField("ID", "song-1"), HaveField("Starred", true), HaveField("Rating", 5))))
			Expect(call("PUT", "/preference/song/song-1/dislike").Code).To(Equal(200))
			Expect(list("/song?starred=true")).To(BeEmpty())
			Expect(list("/song?recommended=true")).To(ConsistOf(HaveField("ID", "song-2")))
			Expect(list("/song")).To(HaveLen(2))
			owner := testUser
			testUser = model.User{ID: "other", UserName: "other", Name: "Other", NewPassword: "password"}
			putUsers(ctx, ds, &testUser)
			Expect(list("/song?recommended=true")).To(HaveLen(2))
			Expect(list("/song?collected=true")).To(BeEmpty())
			testUser = owner
			Expect(call("PUT", "/preference/song/song-1/neutral").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(HaveLen(2))
			Expect(list("/song?starred=true")).To(BeEmpty())
		})
		It("collects the entire album without starring its tracks and reverses album exclusions", func() {
			Expect(ds.Album().Put(ctx, &model.Album{ID: "album-1", Name: "Test", LibraryID: model.DefaultLibraryID})).To(Succeed())
			testSongs[1].AlbumID = "album-1"
			Expect(ds.MediaFile().Put(ctx, &testSongs[1])).To(Succeed())
			Expect(call("PUT", "/preference/album/album-1/like").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(HaveLen(2))
			Expect(list("/song?starred=true")).To(BeEmpty())
			Expect(call("GET", "/album?starred=true").Body.String()).To(ContainSubstring("album-1"))
			Expect(call("PUT", "/preference/album/album-1/dislike").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(BeEmpty())
			hidden := call("GET", "/album?recommended=true")
			Expect(hidden.Code).To(Equal(200))
			Expect(hidden.Body.String()).NotTo(ContainSubstring("album-1"))
			Expect(call("PUT", "/preference/album/album-1/neutral").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(HaveLen(2))
		})
		It("saves an artist and excludes their tracks until their rating changes", func() {
			putArtist()
			Expect(call("PUT", "/preference/artist/artist-1/like").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(HaveField("ID", "song-1")))
			Expect(call("GET", "/artist?starred=true").Body.String()).To(ContainSubstring("artist-1"))
			Expect(call("PUT", "/preference/artist/artist-1/dislike").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(ConsistOf(HaveField("ID", "song-2")))
			hidden := call("GET", "/artist?recommended=true")
			Expect(hidden.Code).To(Equal(200))
			Expect(hidden.Body.String()).NotTo(ContainSubstring("artist-1"))
			Expect(call("PUT", "/preference/artist/artist-1/neutral").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(HaveLen(2))
		})
		It("rejects unknown preferences and missing targets", func() {
			Expect(call("PUT", "/preference/song/song-1/bad").Code).To(Equal(400))
			Expect(call("PUT", "/preference/song/absent/like").Code).To(Equal(404))
			Expect(list("/song?collected=true")).To(BeEmpty())
		})
		It("marks only the current user's saved tracks in the shared list", func() {
			Expect(call("PUT", "/collection/song-1").Code).To(Equal(200))
			Expect(list("/song")).To(ConsistOf(
				And(HaveField("ID", "song-1"), HaveField("Collected", true)),
				And(HaveField("ID", "song-2"), HaveField("Collected", false)),
			))
			testUser = model.User{ID: "other", UserName: "other", Name: "Other", NewPassword: "password"}
			putUsers(ctx, ds, &testUser)
			Expect(list("/song")).To(HaveEach(HaveField("Collected", false)))
		})
		It("keeps membership private, idempotent and independent of the shared songs", func() {
			owner := testUser
			Expect(call("PUT", "/collection/song-1").Code).To(Equal(200))
			Expect(call("PUT", "/collection/song-1").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(HaveField("ID", "song-1")))
			Expect(list("/song?collected=true&id=song-2")).To(BeEmpty())
			testUser = model.User{ID: "other", UserName: "other", Name: "Other", NewPassword: "password"}
			putUsers(ctx, ds, &testUser)
			Expect(list("/song?collected=true")).To(BeEmpty())
			Expect(call("DELETE", "/collection/song-1?user_id=user-1").Code).To(Equal(200))
			Expect(call("PUT", "/collection/song-2").Code).To(Equal(200))
			testUser = owner
			Expect(list("/song?collected=true")).To(ConsistOf(HaveField("ID", "song-1")))
			Expect(call("DELETE", "/collection/song-1").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(BeEmpty())
			Expect(list("/song")).To(HaveLen(2))
		})
		It("requires authentication and access to the song", func() {
			router.ServeHTTP(w, createUnauthenticatedRequest("PUT", "/collection/song-1", nil))
			Expect(w.Code).To(Equal(401))
			Expect(call("PUT", "/collection/unknown").Code).To(Equal(404))
			Expect(ds.User().SetUserLibraries(ctx, testUser.ID, nil)).To(Succeed())
			Expect(call("PUT", "/collection/song-1").Code).To(Equal(404))
		})
		It("tracks independent retention reasons and removes membership only after the last reason is gone", func() {
			Expect(ds.Album().Put(ctx, &model.Album{ID: "album-1", Name: "Test", LibraryID: model.DefaultLibraryID})).To(Succeed())
			putArtist()

			Expect(call("PUT", "/collection/song-1").Code).To(Equal(200))
			Expect(call("PUT", "/preference/song/song-1/like").Code).To(Equal(200))
			Expect(call("PUT", "/preference/album/album-1/like").Code).To(Equal(200))
			Expect(call("PUT", "/preference/artist/artist-1/like").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(And(
				HaveField("ID", "song-1"),
				HaveField("CollectionReasons", ConsistOf("album_like", "artist_like", "manual", "song_like")),
			)))

			Expect(call("PUT", "/preference/song/song-1/neutral").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(And(
				HaveField("ID", "song-1"),
				HaveField("CollectionReasons", ConsistOf("album_like", "artist_like", "manual")),
			)))

			del := call("DELETE", "/collection/song-1")
			Expect(del.Code).To(Equal(200))
			var state model.CollectionState
			Expect(json.Unmarshal(del.Body.Bytes(), &state)).To(Succeed())
			Expect(state.Collected).To(BeTrue())
			Expect(state.Manual).To(BeFalse())

			Expect(call("PUT", "/preference/album/album-1/neutral").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(ConsistOf(And(
				HaveField("ID", "song-1"),
				HaveField("CollectionReasons", ConsistOf("artist_like")),
			)))

			Expect(call("PUT", "/preference/artist/artist-1/neutral").Code).To(Equal(200))
			Expect(list("/song?collected=true")).To(BeEmpty())
		})
		It("auto-collects future tracks for liked artists within accessible libraries without starring tracks", func() {
			putArtist()
			other := model.User{ID: "other", UserName: "other", Name: "Other", NewPassword: "password"}
			putUsers(ctx, ds, &other)

			owner := testUser
			testUser = other
			Expect(call("PUT", "/preference/artist/artist-1/like").Code).To(Equal(200))
			Expect(ds.User().SetUserLibraries(ctx, other.ID, nil)).To(Succeed())
			testUser = owner
			Expect(call("PUT", "/preference/artist/artist-1/like").Code).To(Equal(200))
			Expect(ds.MediaFile().Put(ctx, &model.MediaFile{
				ID:        "song-3",
				LibraryID: model.DefaultLibraryID,
				Title:     "Future Track",
				ArtistID:  "artist-1",
				AlbumID:   "album-1",
				Path:      "/music/song3.mp3",
			})).To(Succeed())

			Expect(list("/song?collected=true")).To(ConsistOf(
				And(HaveField("ID", "song-1"), HaveField("Starred", false), HaveField("CollectionReasons", ConsistOf("artist_like"))),
				And(HaveField("ID", "song-3"), HaveField("Starred", false), HaveField("CollectionReasons", ConsistOf("artist_like"))),
			))

			Expect(ds.User().SetUserLibraries(ctx, other.ID, []int{model.DefaultLibraryID})).To(Succeed())
			testUser = other
			Expect(list("/song?collected=true")).To(ConsistOf(HaveField("ID", "song-1")))
			testUser = owner
		})
		It("resolves preference precedence in track, album, artist order and keeps search available", func() {
			putArtist()
			Expect(ds.Album().Put(ctx, &model.Album{
				ID:            "album-1",
				Name:          "Album One",
				LibraryID:     model.DefaultLibraryID,
				AlbumArtistID: "artist-1",
				Participants:  model.Participants{model.RoleAlbumArtist: {{ID: "artist-1", Name: "One"}}},
			})).To(Succeed())
			Expect(ds.MediaFile().Put(ctx, &model.MediaFile{
				ID:        "song-3",
				LibraryID: model.DefaultLibraryID,
				Title:     "Sibling Track",
				AlbumID:   "album-1",
				ArtistID:  "artist-1",
				Path:      "/music/song3.mp3",
			})).To(Succeed())

			Expect(call("PUT", "/preference/artist/artist-1/dislike").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(ConsistOf(HaveField("ID", "song-2")))
			Expect(albums("/album?recommended=true")).To(BeEmpty())
			Expect(list("/song?title=Test")).To(ContainElement(HaveField("ID", "song-1")))

			Expect(call("PUT", "/preference/album/album-1/like").Code).To(Equal(200))
			Expect(albums("/album?recommended=true")).To(ConsistOf(HaveField("ID", "album-1")))
			Expect(list("/song?recommended=true")).To(ConsistOf(
				HaveField("ID", "song-1"),
				HaveField("ID", "song-2"),
				HaveField("ID", "song-3"),
			))

			Expect(call("PUT", "/preference/song/song-1/dislike").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(ConsistOf(
				HaveField("ID", "song-2"),
				HaveField("ID", "song-3"),
			))

			Expect(call("PUT", "/preference/album/album-1/neutral").Code).To(Equal(200))
			Expect(call("PUT", "/preference/song/song-1/like").Code).To(Equal(200))
			Expect(list("/song?recommended=true")).To(ConsistOf(
				HaveField("ID", "song-1"),
				HaveField("ID", "song-2"),
			))
		})
		It("filters collected albums and artists", func() {
			Expect(ds.Album().Put(ctx, &model.Album{ID: "album-1", Name: "Album One", LibraryID: model.DefaultLibraryID})).To(Succeed())
			putArtist()

			Expect(call("PUT", "/collection/song-1").Code).To(Equal(200))
			Expect(call("GET", "/album?collected=true").Body.String()).To(ContainSubstring("album-1"))
			Expect(call("GET", "/artist?collected=true").Body.String()).To(ContainSubstring("artist-1"))
			Expect(call("DELETE", "/collection/song-1").Code).To(Equal(200))
			Expect(call("GET", "/album?collected=true").Body.String()).To(MatchJSON("[]"))
			Expect(call("GET", "/artist?collected=true").Body.String()).To(MatchJSON("[]"))
		})
	})
	Describe("GET /song", func() {
		Context("when user is authenticated", func() {
			It("returns all songs", func() {
				req := createAuthenticatedRequest("GET", "/song", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response []model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response).To(HaveLen(2))
				Expect(response[0].ID).To(Equal("song-1"))
				Expect(response[0].Title).To(Equal("Test Song 1"))
				Expect(response[1].ID).To(Equal("song-2"))
				Expect(response[1].Title).To(Equal("Test Song 2"))
			})

			It("handles repository errors gracefully", func() {
				useFailingMediaFiles()

				req := createAuthenticatedRequest("GET", "/song", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusInternalServerError))
			})
		})

		Context("when user is not authenticated", func() {
			It("returns unauthorized", func() {
				req := createUnauthenticatedRequest("GET", "/song", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusUnauthorized))
			})
		})
	})

	Describe("GET /song/{id}", func() {
		Context("when user is authenticated", func() {
			It("returns the specific song", func() {
				req := createAuthenticatedRequest("GET", "/song/song-1", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response.ID).To(Equal("song-1"))
				Expect(response.Title).To(Equal("Test Song 1"))
				Expect(response.Artist).To(Equal("Test Artist 1"))
			})

			It("returns 404 for non-existent song", func() {
				req := createAuthenticatedRequest("GET", "/song/non-existent", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusNotFound))
			})

			It("handles repository errors gracefully", func() {
				useFailingMediaFiles()

				req := createAuthenticatedRequest("GET", "/song/song-1", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusInternalServerError))
			})
		})

		Context("when user is not authenticated", func() {
			It("returns unauthorized", func() {
				req := createUnauthenticatedRequest("GET", "/song/song-1", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusUnauthorized))
			})
		})
	})

	Describe("Song endpoints are read-only", func() {
		Context("POST /song", func() {
			It("should not be available (songs are not persistable)", func() {
				newSong := model.MediaFile{
					Title:    "New Song",
					Artist:   "New Artist",
					Album:    "New Album",
					Duration: 200.0,
				}

				body, _ := json.Marshal(newSong)
				req := createAuthenticatedRequest("POST", "/song", body)
				router.ServeHTTP(w, req)

				// Should return 405 Method Not Allowed or 404 Not Found
				Expect(w.Code).To(Equal(http.StatusMethodNotAllowed))
			})
		})

		Context("PUT /song/{id}", func() {
			It("should not be available (songs are not persistable)", func() {
				updatedSong := model.MediaFile{
					ID:       "song-1",
					Title:    "Updated Song",
					Artist:   "Updated Artist",
					Album:    "Updated Album",
					Duration: 250.0,
				}

				body, _ := json.Marshal(updatedSong)
				req := createAuthenticatedRequest("PUT", "/song/song-1", body)
				router.ServeHTTP(w, req)

				// Should return 405 Method Not Allowed or 404 Not Found
				Expect(w.Code).To(Equal(http.StatusMethodNotAllowed))
			})
		})

		Context("DELETE /song/{id}", func() {
			It("should not be available (songs are not persistable)", func() {
				req := createAuthenticatedRequest("DELETE", "/song/song-1", nil)
				router.ServeHTTP(w, req)

				// Should return 405 Method Not Allowed or 404 Not Found
				Expect(w.Code).To(Equal(http.StatusMethodNotAllowed))
			})
		})
	})

	Describe("Query parameters and filtering", func() {
		Context("when using query parameters", func() {
			It("handles pagination parameters", func() {
				req := createAuthenticatedRequest("GET", "/song?_start=0&_end=1", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response []model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response).To(HaveLen(1))
			})

			It("handles sort parameters", func() {
				req := createAuthenticatedRequest("GET", "/song?_sort=title&_order=DESC", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response []model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response).To(HaveLen(2))
				Expect(response[0].ID).To(Equal("song-2"))
				Expect(response[1].ID).To(Equal("song-1"))
			})

			It("handles filter parameters", func() {
				// Properly encode the URL with query parameters
				baseURL := "/song"
				params := url.Values{}
				params.Add("title", "Test Song 1")
				fullURL := baseURL + "?" + params.Encode()

				req := createAuthenticatedRequest("GET", fullURL, nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response []model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response).To(HaveLen(1))
				Expect(response[0].ID).To(Equal("song-1"))
			})
		})
	})

	Describe("Response headers and content type", func() {
		It("sets correct content type for JSON responses", func() {
			req := createAuthenticatedRequest("GET", "/song", nil)
			router.ServeHTTP(w, req)

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(w.Header().Get("Content-Type")).To(ContainSubstring("application/json"))
		})

		It("includes total count header when available", func() {
			req := createAuthenticatedRequest("GET", "/song", nil)
			router.ServeHTTP(w, req)

			Expect(w.Code).To(Equal(http.StatusOK))
			Expect(w.Header().Get("X-Total-Count")).To(Equal("2"))
		})
	})

	Describe("Edge cases and error handling", func() {
		Context("when repository is unavailable", func() {
			It("handles database connection errors", func() {
				useFailingMediaFiles()

				req := createAuthenticatedRequest("GET", "/song", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusInternalServerError))
			})
		})

		Context("when no songs exist", func() {
			It("returns empty array when no songs are found", func() {
				for _, song := range testSongs {
					Expect(ds.MediaFile().Delete(ctx, song.ID)).To(Succeed())
				}

				req := createAuthenticatedRequest("GET", "/song", nil)
				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))

				var response []model.MediaFile
				err := json.Unmarshal(w.Body.Bytes(), &response)
				Expect(err).ToNot(HaveOccurred())

				Expect(response).To(BeEmpty())
			})
		})
	})

	Describe("Authentication middleware integration", func() {
		Context("with different user types", func() {
			It("works with admin users", func() {
				adminUser := model.User{
					ID:          "admin-1",
					UserName:    "admin",
					Name:        "Admin User",
					IsAdmin:     true,
					NewPassword: "adminpass",
				}
				putUsers(ctx, ds, &adminUser)

				// Create JWT token for admin user
				token, err := auth.CreateToken(&adminUser)
				Expect(err).ToNot(HaveOccurred())

				req := createUnauthenticatedRequest("GET", "/song", nil)
				req.Header.Set(consts.UIAuthorizationHeader, "Bearer "+token)

				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))
			})

			It("works with regular users", func() {
				regularUser := model.User{
					ID:          "user-2",
					UserName:    "regular",
					Name:        "Regular User",
					IsAdmin:     false,
					NewPassword: "userpass",
				}
				putUsers(ctx, ds, &regularUser)

				// Create JWT token for regular user
				token, err := auth.CreateToken(&regularUser)
				Expect(err).ToNot(HaveOccurred())

				req := createUnauthenticatedRequest("GET", "/song", nil)
				req.Header.Set(consts.UIAuthorizationHeader, "Bearer "+token)

				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusOK))
			})
		})

		Context("with missing authentication context", func() {
			It("rejects requests without user context", func() {
				req := createUnauthenticatedRequest("GET", "/song", nil)
				// No authentication header added

				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusUnauthorized))
			})

			It("rejects requests with invalid JWT tokens", func() {
				req := createUnauthenticatedRequest("GET", "/song", nil)
				req.Header.Set(consts.UIAuthorizationHeader, "Bearer invalid.token.here")

				router.ServeHTTP(w, req)

				Expect(w.Code).To(Equal(http.StatusUnauthorized))
			})
		})
	})
})
