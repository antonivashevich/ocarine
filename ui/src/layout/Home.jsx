import React, { useEffect, useState } from 'react'
import { useAuthenticated, useTranslate, useVersion } from 'react-admin'
import { useSelector } from 'react-redux'
import Shelf from './Shelf'
import { RiVoiceprintLine } from 'react-icons/ri'
import PulseControls from '../pulse/PulseControls'
import HomeSections from './HomeSections'
import { PulseSphere } from './PulseSphere'
import { list, dailyMix } from './music'

export default function Home() {
  useAuthenticated()
  const t = useTranslate()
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
            genres: [
              ...new Set(
                tracks
                  .flatMap((s) => s.tags?.genre || [s.genre])
                  .filter(Boolean),
              ),
            ],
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
  if (!data)
    return (
      <div className="oc-home" role="status" aria-label={t('ra.page.loading')}>
        <div className="oc-skeleton oc-skeleton-hero" />
        <div className="oc-skeleton-grid">
          <div className="oc-skeleton oc-skeleton-row" />
          <div className="oc-skeleton oc-skeleton-row" />
          <div className="oc-skeleton oc-skeleton-row" />
        </div>
      </div>
    )
  if (data.error)
    return (
      <div className="oc-home">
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
  const updateCollection = (track, collected, collectionReasons) => {
    setData((prev) => {
      if (!prev?.saved) return prev
      const updated = { ...track, collected, collectionReasons }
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
            <PulseControls
              artists={artists}
              genres={data.genres}
              empty={empty}
            />
          </div>
        </div>
      </HomeSections>
    </div>
  )
}
