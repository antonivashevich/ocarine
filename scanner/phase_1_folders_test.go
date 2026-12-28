package scanner

import (
	"os"
	"path/filepath"

	"github.com/navidrome/navidrome/db"
	"github.com/navidrome/navidrome/model"
	"github.com/navidrome/navidrome/persistence"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Library scan suspension", func() {
	It("suspends scanning and preserves existing tracks when a mounted NAS becomes empty", func() {
		ctx := GinkgoT().Context()
		dir := GinkgoT().TempDir()
		ds := persistence.New(db.Db())

		lib := model.Library{Name: "EmptyNAS", Path: dir}
		Expect(ds.Library().Put(ctx, &lib)).To(Succeed())
		mf := model.MediaFile{
			ID:        "nas-track-1",
			LibraryID: lib.ID,
			Path:      "Artist/Album/track.flac",
			Title:     "Preserved Track",
			AlbumID:   "nas-album-1",
			FolderID:  model.FolderID(lib, "Artist/Album"),
			Missing:   false,
		}
		Expect(ds.MediaFile().Put(ctx, &mf)).To(Succeed())

		s := &scannerImpl{ds: ds}
		progress := make(chan *ProgressInfo, 16)
		s.scanFolders(ctx, true, nil, progress)
		close(progress)

		reloaded, err := ds.MediaFile().Get(ctx, mf.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(reloaded.Missing).To(BeFalse())
	})

	It("preserves unvisited folders when the mount fails after preflight", func() {
		ctx := GinkgoT().Context()
		ds := persistence.New(db.Db())
		dir := GinkgoT().TempDir()
		lib := model.Library{Name: "Interrupted NAS", Path: dir}
		Expect(ds.Library().Put(ctx, &lib)).To(Succeed())
		Expect(os.Mkdir(filepath.Join(dir, "Artist"), 0700)).To(Succeed())
		folder := model.NewFolder(lib, "Artist")
		Expect(ds.Folder().Put(ctx, folder)).To(Succeed())
		track := model.MediaFile{ID: "interrupted-track", LibraryID: lib.ID, Path: "Artist/song.flac", FolderID: folder.ID, AlbumID: "interrupted-album"}
		Expect(ds.MediaFile().Put(ctx, &track)).To(Succeed())
		state := &scanState{libraries: model.Libraries{lib}, fullScan: true}
		phase := createPhaseFolders(ctx, state, ds)
		Expect(phase.jobs).To(HaveLen(1))
		Expect(phase.jobs[0].lastUpdates).To(HaveKey(folder.ID))
		Expect(os.Rename(dir, dir+"-offline")).To(Succeed())
		DeferCleanup(func() { Expect(os.Rename(dir+"-offline", dir)).To(Succeed()) })
		_ = runPhase[*folderEntry](ctx, 1, phase)()
		Expect(state.failedLibs).To(HaveKeyWithValue(lib.ID, true))
		saved, err := ds.MediaFile().Get(ctx, track.ID)
		Expect(err).NotTo(HaveOccurred())
		Expect(saved.Missing).To(BeFalse())
	})
})
