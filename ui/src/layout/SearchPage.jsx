import React, { useEffect, useState } from 'react'
import { useAuthenticated, useTranslate, useVersion } from 'react-admin'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useHistory, useLocation } from 'react-router-dom'
import { RiPlayFill, RiPlayListAddLine, RiSearchLine } from 'react-icons/ri'
import { addTracks, playTracks } from '../actions'
import { CollectionButton } from '../common/CollectionButton'
import { LoveButton } from '../common/LoveButton'
import subsonic from '../subsonic'
import { search } from './search'

export default function SearchPage() {
  useAuthenticated()
  const t = useTranslate()
  const dispatch = useDispatch()
  const history = useHistory()
  const location = useLocation()
  const version = useVersion()
  const libraries = useSelector((s) => s.library.selectedLibraries)
  const initialQ = new URLSearchParams(location.search).get('q') || ''
  const [input, setInput] = useState(initialQ)
  const [limit, setLimit] = useState(24)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)

  useEffect(() => {
    setInput(initialQ)
    setLimit(24)
  }, [initialQ])

  const q = initialQ.trim()

  useEffect(() => {
    let live = true
    if (!q) {
      setRows([])
      setLoading(false)
      setError(false)
      return
    }
    setLoading(true)
    setError(false)
    search(q, () => live, limit)
      .then((res) => {
        if (live) {
          setRows(res)
          setLoading(false)
        }
      })
      .catch(() => {
        if (live) {
          setError(true)
          setLoading(false)
        }
      })
    return () => {
      live = false
    }
  }, [q, libraries, version, attempt, limit])

  const submit = (e) => {
    e.preventDefault()
    history.push('/search?q=' + encodeURIComponent(input.trim()))
  }

  const grouped = {
    artist: rows.filter((r) => r.type === 'artist').map((r) => r.item),
    album: rows.filter((r) => r.type === 'album').map((r) => r.item),
    song: rows.filter((r) => r.type === 'song').map((r) => r.item),
    playlist: rows.filter((r) => r.type === 'playlist').map((r) => r.item),
  }
  const songMap = Object.fromEntries(grouped.song.map((s) => [s.id, s]))
  const songIds = grouped.song.map((s) => s.id)

  return (
    <div className="oc-home oc-search-page">
      <form className="oc-search-bar" onSubmit={submit}>
        <RiSearchLine aria-hidden="true" />
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('ocarine.search')}
          aria-label={t('ocarine.search')}
        />
        <button type="submit">{t('ra.action.search')}</button>
      </form>

      {loading && <p>{t('ra.page.loading')}</p>}
      {error && (
        <button type="button" onClick={() => retry(attempt + 1)}>
          {t('ocarine.retry')}
        </button>
      )}
      {!loading && !error && q && rows.length === 0 && (
        <p>{t('ocarine.nothing')}</p>
      )}

      {!loading && !error && (
        <>
          {['artist', 'album', 'playlist'].map((type) =>
            grouped[type].length ? (
              <section key={type}>
                <h2>{t('resources.' + type + '.name', { smart_count: 2 })}</h2>
                <div className={'oc-row ' + type}>
                  {grouped[type].map((item) => (
                    <div
                      className="oc-card"
                      key={item.id}
                      data-disliked={item.rating === 1 && !item.starred}
                    >
                      <Link to={`/${type}/${item.id}/show`}>
                        <img
                          loading="lazy"
                          alt=""
                          src={subsonic.getCoverArtUrl(item, 300)}
                        />
                        <b title={item.name}>{item.name}</b>
                        <small>
                          {type === 'artist'
                            ? item.songCount != null &&
                              t('ocarine.trackCount', {
                                smart_count: item.songCount,
                              })
                            : item.albumArtist || item.ownerName || item.year}
                        </small>
                      </Link>
                      <div className="oc-card-actions">
                        <LoveButton resource={type} record={item} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null,
          )}

          {grouped.song.length > 0 && (
            <section>
              <h2>{t('resources.song.name', { smart_count: 2 })}</h2>
              <div className="oc-row song">
                {grouped.song.map((s) => (
                  <div
                    key={s.id}
                    className="oc-pick"
                    data-disliked={s.rating === 1 && !s.starred}
                  >
                    <button
                      onClick={() =>
                        dispatch(playTracks(songMap, songIds, s.id))
                      }
                    >
                      <span className="oc-thumb">
                        <img alt="" src={subsonic.getCoverArtUrl(s, 120)} />
                        <RiPlayFill aria-hidden="true" />
                      </span>
                      <span>
                        <b>{s.title}</b>
                        <small>
                          {[s.artist, s.album].filter(Boolean).join(' · ')}
                        </small>
                      </span>
                    </button>
                    <div className="oc-pick-actions">
                      <CollectionButton record={s} />
                      <LoveButton resource="song" record={s} />
                      <button
                        aria-label={t('ocarine.add')}
                        title={t('ocarine.add')}
                        onClick={() => dispatch(addTracks({ [s.id]: s }))}
                      >
                        <RiPlayListAddLine />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {Object.values(grouped).some((items) => items.length === limit) && (
            <button
              className="oc-load-more"
              onClick={() => setLimit((n) => n + 24)}
            >
              {t('ocarine.loadMore')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
