//go:build !windows

package nativeapi

import (
	"syscall"

	"github.com/navidrome/navidrome/model"
)

func diskUsage(path string) *model.DiskUsage {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(path, &stat); err != nil || stat.Bsize <= 0 {
		return nil
	}
	bsize := uint64(stat.Bsize)
	return &model.DiskUsage{
		Path:      path,
		Total:     stat.Blocks * bsize,
		Free:      stat.Bfree * bsize,
		Available: stat.Bavail * bsize,
	}
}
