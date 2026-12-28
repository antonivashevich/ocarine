//go:build windows

package nativeapi

import "github.com/navidrome/navidrome/model"

func diskUsage(_ string) *model.DiskUsage {
	return nil
}
