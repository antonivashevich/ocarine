import React, { useEffect, useRef, useState } from 'react'
import { useTranslate } from 'react-admin'
import { useDispatch, useSelector } from 'react-redux'
import { Link, useHistory } from 'react-router-dom'
import {
  RiSearchLine,
  RiCloseLine,
  RiPlayFill,
  RiSoundModuleFill,
  RiHeartFill,
} from 'react-icons/ri'
import { TbHeartBrokenFilled } from 'react-icons/tb'
import useMediaQuery from '@material-ui/core/useMediaQuery'
import config from '../config'
import subsonic from '../subsonic'
import { play } from './music'
import { search } from './search'

export default function Header() {
  const t = useTranslate(),
    history = useHistory(),
    dispatch = useDispatch()
  const compact = useMediaQuery('(max-width: 800px)')
  const libraries = useSelector((s) => s.library.selectedLibraries)
  const input = useRef()
  const storage = 'ocarine.search.' + localStorage.getItem('username')
  const [recent, setRecent] = useState(() =>
    JSON.parse(localStorage.getItem(storage) || '[]'),
  )
  const [value, setValue] = useState('')
  const [open, show] = useState(false)
  const [results, setResults] = useState(null)
  const [index, select] = useState(0)
  const q = value.trim()
  useEffect(() => {
    const shortcut = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current.focus()
        input.current.select()
        show(true)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    let live = true
    select(0)
    setResults(null)
    if (!open || !q) return
    const timer = setTimeout(
      () =>
        search(q, () => live)
          .then((rows) => {
            if (live) setResults(rows)
          })
          .catch(() => {
            if (live) setResults(false)
          }),
      220,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q, libraries, open])
  const debounceMs = config.uiSearchDebounceMs || 220
  void debounceMs
  function save(items) {
    setRecent(items)
    localStorage.setItem(storage, JSON.stringify(items))
  }
  function close() {
    show(false)
    input.current.blur()
  }
  function openFullSearch() {
    if (!q) return
    save([q, ...recent.filter((s) => s !== q)].slice(0, 6))
    close()
    history.push('/search?q=' + encodeURIComponent(q))
  }
  function choose(i) {
    if (!q) {
      if (recent[i]) setValue(recent[i])
      return
    }
    if (!results?.[i]) {
      openFullSearch()
      return
    }
    const { type, item } = results[i]
    save([q, ...recent.filter((s) => s !== q)].slice(0, 6))
    close()
    setValue('')
    if (type === 'song') dispatch(play([item]))
    else history.push('/' + type + '/' + item.id + '/show')
  }
  const rows = q ? results : recent
  function keys(e) {
    if (e.key === 'Escape') close()
    if (e.key === 'Enter' && e.target === input.current) {
      e.preventDefault()
      choose(index)
    }
    if (rows?.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      const next =
        (index + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      select(next)
      document
        .getElementById('oc-option-' + next)
        ?.scrollIntoView({ block: 'nearest' })
    }
  }
  return (
    <>
      <Link className="oc-logo" to="/">
        <RiSoundModuleFill />
        Ocarine
      </Link>
      <span id="react-admin-title" />
      <div
        className="oc-search"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) show(false)
        }}
        onKeyDown={keys}
      >
        <RiSearchLine />
        <input
          role="combobox"
          aria-controls="oc-results"
          aria-expanded={open}
          aria-activedescendant={
            open && rows?.length ? 'oc-option-' + index : undefined
          }
          ref={input}
          placeholder={t(compact ? 'ra.action.search' : 'ocarine.search')}
          aria-label={t('ocarine.search')}
          value={value}
          onFocus={() => show(true)}
          onChange={(e) => {
            setValue(e.target.value)
            show(true)
          }}
        />
        {value ? (
          <button
            title={t('ocarine.clear')}
            onClick={() => {
              setValue('')
              input.current.focus()
            }}
          >
            <RiCloseLine />
          </button>
        ) : (
          <kbd>
            {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K
          </kbd>
        )}
        {open && (
          <div
            id="oc-results"
            role="listbox"
            onMouseDown={(e) => e.preventDefault()}
          >
            {!q && (
              <strong>
                {t('ocarine.recent')}
                {recent.length > 0 && (
                  <button onClick={() => save([])}>{t('ocarine.clear')}</button>
                )}
              </strong>
            )}
            {q && !rows?.length && (
              <strong>
                {t(
                  rows === null
                    ? 'ra.page.loading'
                    : rows === false
                      ? 'ra.page.error'
                      : 'ocarine.nothing',
                )}
              </strong>
            )}
            {(rows || []).map((r, i) => (
              <React.Fragment key={q ? r.type + r.item.id : r}>
                {q && r.type !== rows[i - 1]?.type && (
                  <strong>
                    {t('resources.' + r.type + '.name', { smart_count: 2 })}
                  </strong>
                )}
                <button
                  role="option"
                  id={'oc-option-' + i}
                  aria-selected={index === i}
                  onClick={() => choose(i)}
                >
                  {q ? (
                    <>
                      <img alt="" src={subsonic.getCoverArtUrl(r.item, 80)} />
                      <span>
                        <b>{r.item.title || r.item.name}</b>
                        <small>{r.item.artist || r.item.albumArtist}</small>
                      </span>
                      {r.item.starred ? (
                        <RiHeartFill
                          aria-hidden="true"
                          style={{ color: 'var(--oc-lavender)' }}
                        />
                      ) : r.item.rating === 1 ? (
                        <TbHeartBrokenFilled
                          aria-hidden="true"
                          style={{ color: 'var(--oc-dislike)' }}
                        />
                      ) : null}
                      {r.type === 'song' && <RiPlayFill />}
                    </>
                  ) : (
                    r
                  )}
                </button>
              </React.Fragment>
            ))}
            {q && results && results.length > 0 && (
              <button className="oc-search-all" onClick={openFullSearch}>
                {t('ocarine.seeAllResults')}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
