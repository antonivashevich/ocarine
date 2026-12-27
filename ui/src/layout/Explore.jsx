import React, { useEffect, useState } from 'react'
import { useAuthenticated, useTranslate, useVersion } from 'react-admin'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import {
  RiAlbumLine,
  RiCompass3Line,
  RiDiscLine,
  RiPlayList2Line,
  RiUserVoiceLine,
} from 'react-icons/ri'
import Shelf from './Shelf'
import { list } from './music'
export default function Explore() {
  useAuthenticated()
  const t = useTranslate()
  const version = useVersion()
  const libraries = useSelector((s) => s.library.selectedLibraries)
  const [data, setData] = useState(null)
  const [attempt, retry] = useState(0)

  useEffect(() => {
    let live = true
    setData(null)
    Promise.all([
      list('album', 'recently_added', {}, 12),
      list('artist', 'song_count', {}, 12),
      list('album', 'random', {}, 12),
      list('song', 'recently_added', {}, 12),
      list('playlist', 'updated_at', { public: true }, 8).catch(() => []),
    ])
      .then(([albums, artists, random, songs, playlists]) => {
        if (live)
          setData({
            albums,
            artists,
            random,
            songs,
            playlists: playlists.filter((p) => p.public),
          })
      })
      .catch(() => {
        if (live) setData({ error: true })
      })
    return () => {
      live = false
    }
  }, [libraries, attempt, version])

  if (!data)
    return (
      <div
        className="oc-home oc-explore"
        role="status"
        aria-label={t('ra.page.loading')}
      >
        <div className="oc-skeleton-grid">
          <div className="oc-skeleton oc-skeleton-card" />
          <div className="oc-skeleton oc-skeleton-card" />
          <div className="oc-skeleton oc-skeleton-card" />
          <div className="oc-skeleton oc-skeleton-card" />
        </div>
      </div>
    )
  if (data.error)
    return (
      <div className="oc-home oc-explore">
        <div className="oc-error-state" role="alert">
          <p>{t('ra.page.error')}</p>
          <button
            type="button"
            className="oc-retry-btn"
            onClick={() => retry(attempt + 1)}
          >
            {t('ocarine.retry')}
          </button>
        </div>
      </div>
    )

  const updateCollection = (track, collected, reasons) => {
    setData((prev) => {
      if (!prev?.songs) return prev
      const replace = (s) =>
        s.id === track.id
          ? {
              ...s,
              collected,
              collectionReasons: reasons ?? s.collectionReasons,
            }
          : s
      return { ...prev, songs: prev.songs.map(replace) }
    })
  }

  const { albums, artists, random, songs, playlists } = data
  const empty =
    !albums.length && !artists.length && !songs.length && !playlists.length

  return (
    <div className="oc-home oc-explore">
      <div className="oc-home-head">
        <div>
          <strong>
            <RiCompass3Line size={20} aria-hidden="true" />{' '}
            {t('ocarine.library')}
          </strong>
          <p className="oc-explore-sub">{t('ocarine.explore')}</p>
        </div>
        <div className="oc-explore-links">
          <Link to="/album/all">
            <RiAlbumLine aria-hidden="true" />
            {t('ocarine.albums')}
          </Link>
          <Link to="/artist">
            <RiUserVoiceLine aria-hidden="true" />
            {t('ocarine.artists')}
          </Link>
          <Link to="/song">
            <RiDiscLine aria-hidden="true" />
            {t('ocarine.tracks')}
          </Link>
          <Link to="/playlists/shared">
            <RiPlayList2Line aria-hidden="true" />
            {t('resources.playlist.name', { smart_count: 2 })}
          </Link>
        </div>
      </div>
      {empty ? (
        <p className="oc-explore-empty">{t('ocarine.empty')}</p>
      ) : (
        <>
          <Shelf
            title="new"
            items={albums}
            type="album"
            to="/album/recentlyAdded"
          />
          <Shelf
            title="exploreArtists"
            items={artists}
            type="artist"
            to="/artist"
          />
          <Shelf
            title="discover"
            items={random.filter((a) => !albums.some((b) => a.id === b.id))}
            type="album"
            to="/album/random"
          />
          <Shelf
            title="sharedPlaylists"
            items={playlists}
            type="playlist"
            to="/playlists/shared"
          />
          <Shelf
            title="sharedTracks"
            items={songs.slice(0, 6)}
            type="song"
            to="/song"
            onCollectionChange={updateCollection}
          />
        </>
      )}
    </div>
  )
}
