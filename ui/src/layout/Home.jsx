import React, { useEffect, useState } from 'react'
import { useAuthenticated, useTranslate, useVersion } from 'react-admin'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import {
  RiVoiceprintLine,
  RiPlayFill,
  RiShuffleLine,
  RiPlayListAddLine,
} from 'react-icons/ri'
import { addTracks, shuffleTracks } from '../actions'
import { CollectionButton } from '../common/CollectionButton'
import { PlayButton } from '../common/PlayButton'
import HomeSections from './HomeSections'
import { PulseSphere } from './PulseSphere'
import subsonic from '../subsonic'
import { list, play, dailyMix } from './music'

const art = (s) => subsonic.getCoverArtUrl(s, 300)
function Shelf({ title, items, type, to, onCollectionChange }) {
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
                    : [s.year, s.albumArtist || s.artist]
                        .filter(Boolean)
                        .join(' · ')}
                </small>
              </Link>
              <PlayButton
                record={s}
                artist={type === 'artist'}
                className="oc-album-play"
              />
            </div>
          ),
        )}
      </div>
    </section>
  )
}
export default function Home() {
  useAuthenticated()
  const t = useTranslate(),
    dispatch = useDispatch()
  const version = useVersion()
  const libraries = useSelector((s) => s.library.selectedLibraries)
  const [data, setData] = useState(null)
  const [attempt, retry] = useState(0)
  const user = localStorage.getItem('username')
  useEffect(() => {
    let live = true
    setData(null)
    const recommendations = (resource, field, filter, limit) =>
      list(resource, field, { ...filter, recommended: true }, limit)
    Promise.all([
      recommendations('song', 'play_date', {}, 12),
      recommendations('song', 'title', { collected: true }, 24),
      recommendations('song', 'recently_added', {}, 64),
      recommendations('album', 'recently_added'),
      recommendations('artist', 'song_count'),
      recommendations('album', 'random'),
    ])
      .then(([history, saved, tracks, albums, artists, random]) => {
        if (live)
          setData({
            history: history.filter((s) => s.playCount || s.playDate),
            saved,
            albums,
            artists,
            random,
            mix: dailyMix(
              [...history.filter((s) => s.playCount), ...saved],
              tracks,
              user + new Date().toDateString(),
            ),
          })
      })
      .catch(() => {
        if (live) setData({ error: true })
      })
    return () => {
      live = false
    }
  }, [libraries, user, attempt, version])
  if (!data) return <div className="oc-home">{t('ra.page.loading')}</div>
  if (data.error)
    return (
      <div className="oc-home">
        <button onClick={() => retry(attempt + 1)}>{t('ocarine.retry')}</button>
      </div>
    )
  const updateCollection = (track, collected) => {
    setData((prev) => {
      if (!prev?.saved) return prev
      const updated = { ...track, collected }
      const others = prev.saved.filter((song) => song.id !== track.id)
      const replace = (song) => (song.id === track.id ? updated : song)
      return {
        ...prev,
        history: prev.history.map(replace),
        mix: prev.mix.map(replace),
        saved: collected ? [updated, ...others] : others,
      }
    })
  }
  const { history, saved, albums, artists, random, mix } = data
  const empty = !mix.length
  const shelves = {
    quick: (
      <Shelf
        key="quick"
        type="song"
        onCollectionChange={updateCollection}
        title={history.length ? 'quick' : 'picks'}
        items={(history.length ? history : mix).slice(0, 6)}
        to={history.length ? '/album/recentlyPlayed' : '/song'}
      />
    ),
    new: (
      <Shelf
        key="new"
        type="album"
        title="new"
        items={albums}
        to="/album/recentlyAdded"
      />
    ),
    saved: (
      <Shelf
        key="saved"
        type="song"
        onCollectionChange={updateCollection}
        title="saved"
        items={saved.slice(0, 6)}
        to="/collection"
      />
    ),
    exploreArtists: (
      <Shelf
        key="exploreArtists"
        type="artist"
        title="exploreArtists"
        items={artists}
        to="/artist"
      />
    ),
    discover: (
      <Shelf
        key="discover"
        type="album"
        title="discover"
        items={random.filter((a) => !albums.some((b) => a.id === b.id))}
        to="/album/all"
      />
    ),
  }
  return (
    <div className="oc-home">
      <HomeSections key={user} user={user} shelves={shelves}>
        <div className="oc-hero">
          <PulseSphere />
          <div className="oc-intro">
            <strong>
              <RiVoiceprintLine size={21} aria-hidden />
              {t('ocarine.daily')}
            </strong>
            <h1>{t('ocarine.pulse')}</h1>
            <p>
              {t(
                empty
                  ? 'ocarine.empty'
                  : history.length || saved.length
                    ? 'ocarine.based'
                    : 'ocarine.explore',
              )}
            </p>
            <button disabled={empty} onClick={() => dispatch(play(mix))}>
              <RiPlayFill size={23} />
              {t('ocarine.playPulse')}
            </button>
            <button
              disabled={empty}
              aria-label={t('ocarine.shuffle')}
              title={t('ocarine.shuffle')}
              onClick={() =>
                dispatch(
                  shuffleTracks(Object.fromEntries(mix.map((s) => [s.id, s]))),
                )
              }
            >
              <RiShuffleLine size={20} />
            </button>
          </div>
        </div>
      </HomeSections>
    </div>
  )
}
