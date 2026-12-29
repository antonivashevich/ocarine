import useMediaSession from './useMediaSession'
import React, { useCallback, useEffect, useState, useRef } from 'react'
import { useDispatch } from 'react-redux'
import { Link, useTranslate } from 'react-admin'
import {
  RiSaveLine,
  RiArrowDownSLine,
  RiEqualizerLine,
  RiShuffleLine,
  RiSkipBackFill,
  RiPlayFill,
  RiPauseFill,
  RiSkipForwardFill,
  RiRepeatLine,
  RiRepeatOneLine,
  RiVolumeUpLine,
  RiVolumeMuteLine,
  RiPlayListLine,
  RiCloseLine,
  RiArrowUpLine,
  RiArrowDownLine,
  RiFullscreenLine,
  RiMusic2Line,
  RiMicLine,
} from 'react-icons/ri'
import {
  removeTrack,
  setPlayMode,
  clearQueue,
  openSaveQueueDialog,
} from '../actions'
import { ArtistLinkField } from '../common/ArtistLinkField'
import PlayerToolbar from './PlayerToolbar'
import { qualities, bitrates } from '../transcode/browserProfile'
import './Dock.css'
import subsonic from '../subsonic'

const clock = (n) =>
  Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
function parseLyrics(raw) {
  if (!raw || typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.[0]?.line) ? parsed[0].line : null
  } catch {
    return null
  }
}
function Seek({ audio, track }) {
  const t = useTranslate()
  const [time, set] = useState(0)
  useEffect(() => {
    if (!audio) return
    const update = () => set(audio.currentTime || 0)
    update()
    audio.addEventListener('timeupdate', update)
    return () => audio.removeEventListener('timeupdate', update)
  }, [audio, track])
  const duration = Number.isFinite(audio?.duration)
    ? audio.duration
    : track?.duration || 0
  return (
    <div className="oc-time">
      {clock(time)}
      <input
        type="range"
        aria-label={t('ocarine.seek')}
        min="0"
        max={duration}
        step="0.1"
        style={{
          '--progress':
            (duration ? Math.min(time / duration, 1) * 100 : 0) + '%',
        }}
        value={time}
        disabled={!duration || !audio || track?.isRadio}
        onChange={(e) => {
          audio.currentTime = +e.target.value
        }}
      />
      {clock(duration)}
    </div>
  )
}
export default function Dock({
  audio,
  state,
  engine,
  quality,
  onQualityChange,
  onSkip,
}) {
  const t = useTranslate(),
    dispatch = useDispatch()
  const [expanded, expand] = useState(false)
  const [panel, set] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const [playing, start] = useState(false)
  const [volume, adjust] = useState(state.volume)
  const drag = useRef()
  const panelRef = useRef(null)
  useEffect(() => {
    if (!panel) return
    const opener = document.activeElement
    panelRef.current?.querySelector('.close')?.focus()
    panelRef.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView?.({ block: 'nearest' })
    return () => opener?.focus?.({ preventScroll: true })
  }, [panel])
  const { queue, mode } = state
  const track =
    queue.find((s) => s.uuid === state.current?.uuid) ||
    queue[state.savedPlayIndex] ||
    queue[0]
  const song = track?.song
  const isPulse = !!song?.pulse
  useEffect(() => {
    if (isPulse && panel === 'queue') set('')
  }, [isPulse, panel])
  const lastPulseTrack = isPulse && queue.at(-1) === track
  const next = useCallback(() => {
    onSkip?.()
    if (lastPulseTrack) audio.pause()
    else audio.playNext()
  }, [audio, lastPulseTrack, onSkip])
  useMediaSession(audio, track, next)
  const artist =
    !track?.isRadio &&
    song?.artist &&
    (song.artistId || song.participants?.artist?.length) ? (
      <ArtistLinkField source="artist" record={song} />
    ) : (
      track?.singer
    )
  useEffect(() => {
    if (!audio) return
    const update = () => {
      start(!audio.paused)
      adjust(audio.muted ? 0 : audio.volume)
    }
    const events = ['play', 'pause', 'ended', 'volumechange', 'emptied']
    update()
    events.forEach((e) => audio.addEventListener(e, update))
    return () => events.forEach((e) => audio.removeEventListener(e, update))
  }, [audio])
  useEffect(() => {
    if (!panel && !expanded) return
    if (!track) {
      expand(false)
      set('')
      return
    }
    const escape = (e) => {
      if (e.key === 'Escape') {
        if (panel) set('')
        else expand(false)
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [panel, expanded, track])
  useEffect(() => {
    if (!confirmClear) return
    const timer = setTimeout(() => setConfirmClear(false), 4000)
    return () => clearTimeout(timer)
  }, [confirmClear])
  useEffect(() => {
    if (panel !== 'queue') setConfirmClear(false)
  }, [panel])
  const toggle = (p) => set(panel === p ? '' : p)
  const button = (
    key,
    Icon,
    click,
    on = false,
    disabled = !track || !audio,
    extra = {},
  ) => (
    <button
      className={'oc-btn ' + key + (on ? ' selected' : '')}
      disabled={disabled}
      title={t('ocarine.' + key)}
      aria-label={t('ocarine.' + key)}
      onClick={click}
      {...extra}
    >
      <Icon />
    </button>
  )
  const move = (oldIndex, newIndex) => {
    if (Number.isInteger(oldIndex) && queue[oldIndex] && queue[newIndex])
      engine.current.onAudioListsSortEnd({ oldIndex, newIndex })
  }
  const clear = (event) => {
    engine?.current?.onDeleteAudioLists?.()(event)
    dispatch(clearQueue())
    setConfirmClear(false)
    set('')
  }
  const requestClear = (event) => {
    if (queue.length > 1 && !confirmClear) {
      setConfirmClear(true)
      return
    }
    clear(event)
  }
  const change = (m) => dispatch(setPlayMode(m))
  const one = mode === 'singleLoop'
  const lyrics = parseLyrics(song?.lyrics)
  useEffect(() => {
    if (panel === 'lyrics' && !lyrics?.length) set('')
  }, [panel, lyrics?.length])
  return (
    <div
      data-idle={!track}
      className={'oc-player' + (expanded && track ? ' oc-expanded' : '')}
      onClickCapture={(e) => {
        if (e.target.closest('a')) {
          expand(false)
          set('')
        }
      }}
    >
      {expanded && panel && (
        <div className="oc-shade" onClick={() => set('')} />
      )}
      {panel && track && (
        <aside
          ref={panelRef}
          id={'oc-panel-' + panel}
          className={'oc-panel ' + panel}
          aria-label={t('ocarine.' + panel)}
        >
          <header>
            {t('ocarine.' + panel)} {panel === 'queue' && queue.length}
            {panel === 'queue' && !track.isRadio && (
              <button
                className="oc-save"
                aria-label={t('ocarine.save')}
                title={t('ocarine.save')}
                onClick={() => dispatch(openSaveQueueDialog())}
              >
                <RiSaveLine />
              </button>
            )}
            {panel === 'queue' && (
              <button
                className={confirmClear ? 'oc-clear-confirm' : undefined}
                aria-label={
                  confirmClear
                    ? t('ra.action.confirm') + ' ' + t('ocarine.clear')
                    : t('ocarine.clear')
                }
                onClick={requestClear}
              >
                {t(confirmClear ? 'ra.action.confirm' : 'ocarine.clear')}
              </button>
            )}
            {button('close', RiCloseLine, () => set(''), false, false)}
          </header>
          {panel === 'queue' ? (
            queue.map((s, i) => (
              <div
                className={
                  'oc-entry ' + (track.uuid === s.uuid ? 'current' : '')
                }
                role="group"
                aria-label={s.name}
                aria-current={track.uuid === s.uuid ? 'true' : undefined}
                key={s.uuid}
                draggable
                onDragStart={() => {
                  drag.current = i
                }}
                onDragEnd={() => {
                  drag.current = null
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  move(drag.current, i)
                }}
              >
                <button disabled={!audio} onClick={() => audio.playByIndex(i)}>
                  <em>{i + 1}</em>
                  <img alt="" src={s.cover} />
                  <span>
                    <b>{s.name}</b>
                    <small>{s.singer}</small>
                  </span>
                </button>
                {button('up', RiArrowUpLine, () => move(i, i - 1), false, !i)}
                {button(
                  'down',
                  RiArrowDownLine,
                  () => move(i, i + 1),
                  false,
                  i === queue.length - 1,
                )}
                {button(
                  'remove',
                  RiCloseLine,
                  queue.length === 1
                    ? clear
                    : () => dispatch(removeTrack(s.uuid)),
                )}
              </div>
            ))
          ) : (
            <p>{lyrics?.map((line) => line.value).join('\n')}</p>
          )}
        </aside>
      )}
      <footer className="oc-dock">
        {expanded && track && (
          <div className="oc-stage-head">
            {button(
              'collapse',
              RiArrowDownSLine,
              () => expand(false),
              false,
              false,
            )}
            <strong>{t('ocarine.full')}</strong>
            <small>
              {t('ocarine.position', {
                index: queue.indexOf(track) + 1,
                count: queue.length,
              })}
            </small>
          </div>
        )}
        <div className="oc-track">
          {track ? (
            <>
              {expanded ? (
                <div className="oc-art">
                  <img
                    alt=""
                    src={
                      track.isRadio
                        ? track.cover
                        : subsonic.getCoverArtUrl(song, 900)
                    }
                  />
                </div>
              ) : (
                <button
                  aria-label={t('ocarine.full')}
                  title={t('ocarine.full')}
                  onClick={() => {
                    set('')
                    expand(true)
                  }}
                >
                  <img alt={track.name} src={track.cover} />
                </button>
              )}
              {expanded ? (
                <div className="oc-info">
                  <small>
                    {[song?.album, song?.year].filter(Boolean).join(' · ')}
                  </small>
                  <h1>{track.name}</h1>
                  {artist}
                  {song?.suffix && (
                    <small>
                      {[
                        t('ocarine.quality'),
                        song.suffix.toUpperCase(),
                        song.bitRate &&
                          t('ocarine.bitrate', { rate: song.bitRate }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </div>
              ) : (
                <span>
                  {song?.albumId ? (
                    <Link to={'/album/' + song.albumId + '/show'}>
                      {track.name}
                    </Link>
                  ) : (
                    <span>{track.name}</span>
                  )}
                  <small>{artist}</small>
                </span>
              )}
              <ul>
                <PlayerToolbar id={track.trackId} isRadio={track.isRadio} />
              </ul>
            </>
          ) : (
            <>
              <RiMusic2Line />
              <small>{t('ocarine.idle')}</small>
            </>
          )}
        </div>
        <div className="oc-center">
          <div>
            {!isPulse &&
              button(
                'shuffle',
                RiShuffleLine,
                () => change(mode === 'shufflePlay' ? 'order' : 'shufflePlay'),
                mode === 'shufflePlay',
                !track || !audio,
                { 'aria-pressed': mode === 'shufflePlay' },
              )}
            {button('prev', RiSkipBackFill, () => audio.playPrev())}
            {button(
              playing ? 'pause' : 'play',
              playing ? RiPauseFill : RiPlayFill,
              () => audio.togglePlay(),
            )}
            {button('next', RiSkipForwardFill, next)}
            {button(
              one ? 'single' : 'repeat',
              one ? RiRepeatOneLine : RiRepeatLine,
              () =>
                change(
                  one
                    ? 'order'
                    : mode === 'orderLoop'
                      ? 'singleLoop'
                      : 'orderLoop',
                ),
              one || mode === 'orderLoop',
              !track || !audio,
              { 'aria-pressed': one || mode === 'orderLoop' },
            )}
          </div>
          <Seek audio={audio} track={track} />
        </div>
        <div className="oc-tools">
          {!track?.isRadio && track && (
            <label className="oc-quality" title={t('ocarine.nextQuality')}>
              <RiEqualizerLine />
              <select
                aria-label={t('ocarine.playbackQuality')}
                value={quality}
                onChange={(event) => onQualityChange(event.target.value)}
              >
                {qualities.map((value) => (
                  <option key={value} value={value}>
                    {bitrates.includes(value)
                      ? t('ocarine.bitrate', { rate: value })
                      : t('ocarine.' + value)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {lyrics?.length > 0 &&
            button(
              'lyrics',
              RiMicLine,
              () => toggle('lyrics'),
              panel === 'lyrics',
              !track || !audio,
              {
                'aria-expanded': panel === 'lyrics',
                'aria-controls':
                  panel === 'lyrics' ? 'oc-panel-lyrics' : undefined,
              },
            )}
          {!isPulse &&
            button(
              'queue',
              RiPlayListLine,
              () => toggle('queue'),
              panel === 'queue',
              !track || !audio,
              {
                'aria-expanded': panel === 'queue',
                'aria-controls':
                  panel === 'queue' ? 'oc-panel-queue' : undefined,
              },
            )}
          {button(
            'mute',
            volume ? RiVolumeUpLine : RiVolumeMuteLine,
            () => {
              audio.muted = !audio.muted
              if (!audio.volume) {
                audio.volume = 0.5
                audio.muted = false
              }
            },
            !volume,
            !track || !audio,
            { 'aria-pressed': !volume },
          )}
          <input
            aria-label={t('ocarine.volume')}
            type="range"
            min="0"
            max="1"
            step=".01"
            disabled={!audio}
            style={{ '--progress': (volume ?? 1) * 100 + '%' }}
            value={volume ?? 1}
            onChange={(e) => {
              audio.muted = false
              audio.volume = +e.target.value
            }}
          />
          {!expanded &&
            button('full', RiFullscreenLine, () => {
              set('')
              expand(true)
            })}
        </div>
        {expanded && !track?.isRadio && (
          <div className="oc-quality-note">{t('ocarine.nextQuality')}</div>
        )}
      </footer>
    </div>
  )
}
