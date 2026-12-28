package scanner

import (
	"fmt"
	"io/fs"

	"github.com/navidrome/navidrome/core/storage"
	"github.com/navidrome/navidrome/model"
)

const (
	LibraryStatusOK                    = "ok"
	LibraryStatusUnavailable           = "unavailable"
	LibraryStatusEmptySuspectedUnmount = "empty_suspected_unmount"
)

// CheckLibraryHealth verifies that a library root is readable and catches disconnected
// mounts that still appear as an empty directory while the catalog has tracked files.
func CheckLibraryHealth(lib model.Library, trackedItems int) model.LibraryHealth {
	h := model.LibraryHealth{
		ID:     lib.ID,
		Name:   lib.Name,
		Path:   lib.Path,
		Status: LibraryStatusOK,
	}
	fileStore, err := storage.For(lib.Path)
	if err != nil {
		h.Status = LibraryStatusUnavailable
		h.Error = fmt.Sprintf("storage unavailable: %v", err)
		return h
	}
	fsys, err := fileStore.FS()
	if err != nil {
		h.Status = LibraryStatusUnavailable
		h.Error = fmt.Sprintf("filesystem unavailable: %v", err)
		return h
	}
	info, err := fs.Stat(fsys, ".")
	if err != nil {
		h.Status = LibraryStatusUnavailable
		h.Error = fmt.Sprintf("mount unreachable: %v", err)
		return h
	}
	if !info.IsDir() {
		h.Status = LibraryStatusUnavailable
		h.Error = "library root is not a directory"
		return h
	}
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		h.Status = LibraryStatusUnavailable
		h.Error = fmt.Sprintf("cannot read mount directory: %v", err)
		return h
	}
	count := 0
	for _, entry := range entries {
		if !isIgnoredEntry(entry.Name(), entry.IsDir()) {
			count++
		}
	}
	h.EntryCount = count
	if count == 0 && trackedItems > 0 {
		h.Status = LibraryStatusEmptySuspectedUnmount
		h.Error = "library root is empty while catalog contains tracked items; refusing to mark tracks missing"
	}
	return h
}
