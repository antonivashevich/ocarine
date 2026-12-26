import React, { useEffect, useState } from 'react'
import { useAuthenticated, useTranslate, useVersion } from 'react-admin'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import {
  RiAlbumLine,
  RiCompass3Line,
  RiDiscLine,
  RiPlayFill,
  RiPlayList2Line,
  RiPlayListAddLine,
  RiUserVoiceLine,
} from 'react-icons/ri'
import { addTracks } from '../actions'
import { CollectionButton } from '../common/CollectionButton'
import { PlayButton } from '../common/PlayButton'
import subsonic from '../subsonic'
import { list, play } from './music'

const art = (s) => subsonic.getCoverArtUrl(s, 300)

function ExploreShelf({ title, items, type, to, onCollectionChange }) {
  const current = useSelector((s) => s.player.current)
  const t = useTranslate()
  const dispatch = useDispatch()
  if (!items.length) return null
  return (
    <section>
      <h2>
        {t('ocarine.' + title)}
        {to && <Link to={to}>{t('ocarine.more')}</Link>}
      </h2>
      <div className={'oc-row ' + type}>
        {items.map((s) =>
          type === 'song' ? (
            <div
              key={s.id}
              className="oc-pick"
              data-current={current?.trackId === s.id}
              data-playing={current?.trackId === s.id && !current.paused}
            >
              <button onClick={() => dispatch(play(items, s.id))}>
                <span className="oc-thumb">
                  <img alt="" src={art(s)} />
                  <RiPlayFill aria-hidden="true" />
                  <i aria-hidden="true" />
                </span>
                <span>
                  <b>{s.title}</b>
                  <small>{s.artist}</small>
                </span>
              </button>
              <CollectionButton record={s} onChange={onCollectionChange} />
              <button
                aria-label={t('ocarine.add')}
                title={t('ocarine.add')}
                onClick={() => dispatch(addTracks({ [s.id]: s }))}
              >
                <RiPlayListAddLine />
              </button>
            </div>
          ) : (
            <div className="oc-card" key={s.id}>
              <Link to={'/' + type + '/' + s.id + '/show'}>
                <img loading="lazy" alt="" src={art(s)} />
                <b title={s.name}>{s.name}</b>
                <small>
                  {type === 'artist'
                    ? s.songCount != null &&
                      t('ocarine.trackCount', { smart_count: s.songCount })
                    : type === 'playlist'
                      ? [
                          s.ownerName,
                          s.songCount != null &&
                            t('ocarine.trackCount', {
                              smart_count: s.songCount,
                            }),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : [s.year, s.albumArtist || s.artist]
                          .filter(Boolean)
                          .join(' · ')}
                </small>
              </Link>
              {type !== 'playlist' && (
                <PlayButton
                  record={s}
                  artist={type === 'artist'}
                  className="oc-album-play"
                />
              )}
            </div>
          ),
        )}
      </div>
    </section>
  )
}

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

  if (!data) return <div className="oc-home">{t('ra.page.loading')}</div>
  if (data.error)
    return (
      <div className="oc-home">
        <button onClick={() => retry(attempt + 1)}>{t('ocarine.retry')}</button>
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
          <Link to="/playlist">
            <RiPlayList2Line aria-hidden="true" />
            {t('resources.playlist.name', { smart_count: 2 })}
          </Link>
        </div>
      </div>
      {empty ? (
        <p className="oc-explore-empty">{t('ocarine.empty')}</p>
      ) : (
        <>
          <ExploreShelf
            title="new"
            items={albums}
            type="album"
            to="/album/recentlyAdded"
          />
          <ExploreShelf
            title="exploreArtists"
            items={artists}
            type="artist"
            to="/artist"
          />
          <ExploreShelf
            title="discover"
            items={random.filter((a) => !albums.some((b) => a.id === b.id))}
            type="album"
            to="/album/random"
          />
          <ExploreShelf
            title="sharedPlaylists"
            items={playlists}
            type="playlist"
            to="/playlist"
          />
          <ExploreShelf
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
