import config from '../config'

// Pre-built song list views reachable from the navigation, following the same
// pattern as the album lists (see album/albumLists.js). Each entry holds the
// sort and filter query params applied when the user opens that view.
export const songLists = {
  ...(config.enableFavourites && {
    starred: {
      params: 'sort=starred_at&order=DESC&filter={"starred":true}',
    },
  }),
}

export const defaultSongList = 'starred'
