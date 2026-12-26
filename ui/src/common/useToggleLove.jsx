import { useCallback, useEffect, useRef, useState } from 'react'
import { useDataProvider, useNotify, useRefresh } from 'react-admin'
import subsonic from '../subsonic'

export const useToggleLove = (resource, record = {}) => {
  const [loading, setLoading] = useState(false)
  const notify = useNotify()

  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const dataProvider = useDataProvider()
  const refresh = useRefresh()

  const refreshRecord = useCallback(() => {
    // A playlistTrack id is a position, not a stable key: loving a song can drop it out of
    // a smart playlist, and that position then holds a different track. Refetching the row
    // by id would write the neighbour's data under this row, so reload the list instead.
    const isPlaylistTrack = !!record.mediaFileId
    const target = isPlaylistTrack
      ? { resource: 'song', params: { id: record.mediaFileId } }
      : { resource, params: { id: record.id } }

    return dataProvider
      .getOne(target.resource, target.params)
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.log('Error encountered: ' + e)
      })
      .finally(() => {
        if (resource !== 'playlist') {
          refresh()
        }
        if (mountedRef.current) {
          setLoading(false)
        }
      })
  }, [dataProvider, record.mediaFileId, record.id, refresh, resource])

  const toggleLove = async (choice = 'like') => {
    const id = record.mediaFileId || record.id
    if (!id || loading) return
    setLoading(true)
    try {
      if (resource === 'playlist' && !record.mediaFileId) {
        await (record.starred ? subsonic.unstar(id) : subsonic.star(id))
      } else {
        const state = preferenceOf(record) === choice ? 'neutral' : choice
        await dataProvider.setPreference(
          record.mediaFileId ? 'song' : resource,
          { id, state },
        )
      }
      await refreshRecord()
    } catch {
      notify('ra.page.error', 'warning')
      if (mountedRef.current) setLoading(false)
    }
  }

  return [toggleLove, loading]
}

export const preferenceOf = (record) =>
  record.starred ? 'like' : record.rating === 1 ? 'dislike' : 'neutral'
