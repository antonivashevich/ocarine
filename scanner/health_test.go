package scanner

import (
	"os"
	"path/filepath"

	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Library mount health and NAS outage protection", func() {
	It("reports healthy, unavailable, and empty_suspected_unmount accurately", func() {
		dir := GinkgoT().TempDir()
		lib := model.Library{ID: 99, Name: "NAS", Path: dir}

		Expect(CheckLibraryHealth(lib, 0).Status).To(Equal(LibraryStatusOK))

		Expect(CheckLibraryHealth(lib, 42).Status).To(Equal(LibraryStatusEmptySuspectedUnmount))

		Expect(os.WriteFile(filepath.Join(dir, "track.mp3"), []byte("x"), 0600)).To(Succeed())
		h := CheckLibraryHealth(lib, 42)
		Expect(h.Status).To(Equal(LibraryStatusOK))
		Expect(h.EntryCount).To(Equal(1))

		missing := model.Library{ID: 100, Name: "Gone", Path: filepath.Join(dir, "unmounted")}
		Expect(CheckLibraryHealth(missing, 42).Status).To(Equal(LibraryStatusUnavailable))
	})

})
