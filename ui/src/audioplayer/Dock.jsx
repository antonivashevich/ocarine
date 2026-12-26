import React, { useEffect, useState, useRef } from 'react'
import { useDispatch } from 'react-redux'
import { useTranslate } from 'react-admin'
import {
  RiSaveLine,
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
import { setPlayMode, clearQueue, openSaveQueueDialog } from '../actions'
import { ArtistLinkField } from '../common/ArtistLinkField'
import PlayerToolbar from './PlayerToolbar'
import subsonic from '../subsonic'

const clock = (n) =>
  Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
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
export default function Dock({ audio, state, engine }) {
  const t = useTranslate(),
    dispatch = useDispatch()
  const [panel, set] = useState('')
  const [playing, start] = useState(false)
  const [volume, adjust] = useState(state.volume)
  const drag = useRef()
  const { queue, mode } = state
  const track =
    queue.find((s) => s.uuid === state.current?.uuid) ||
    queue[state.savedPlayIndex] ||
    queue[0]
  const song = track?.song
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
    if (!panel) return
    if (!track) set('')
    const escape = (e) => {
      if (e.key === 'Escape') set('')
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [panel, track])
  const toggle = (p) => set(panel === p ? '' : p)
  const button = (
    key,
    Icon,
    click,
    on = false,
    disabled = !track || !audio,
  ) => (
    <button
      className={'oc-btn ' + key + (on ? ' selected' : '')}
      disabled={disabled}
      title={t('ocarine.' + key)}
      aria-label={t('ocarine.' + key)}
      onClick={click}
    >
      <Icon />
    </button>
  )
  const move = (oldIndex, newIndex) => {
    if (Number.isInteger(oldIndex) && queue[oldIndex] && queue[newIndex])
      engine.current.onAudioListsSortEnd({ oldIndex, newIndex })
  }
  const remove = (item, event) => {
    const entry = engine.current.state.audioLists.find(
      (row) => row.uuid === item.uuid,
    )
    if (entry?.__PLAYER_KEY__)
      engine.current.onDeleteAudioLists(entry.__PLAYER_KEY__)(event)
  }
  const change = (m) => dispatch(setPlayMode(m))
  const one = mode === 'singleLoop'
  const lyrics = song?.lyrics && JSON.parse(song.lyrics)?.[0]?.line
  return (
    <div className="oc-player">
      {panel && track && (
        <aside className={'oc-panel ' + panel}>
          <header>
            {t('ocarine.' + panel)} {panel === 'queue' && queue.length}
            {panel === 'queue' && !track.isRadio && (
              <button
                className="oc-save"
                title={t('ocarine.save')}
                onClick={() => dispatch(openSaveQueueDialog())}
              >
                <RiSaveLine />
              </button>
            )}
            {panel === 'queue' && (
              <button
                onClick={(e) => {
                  engine.current.onDeleteAudioLists()(e)
                  dispatch(clearQueue())
                  set('')
                }}
              >
                {t('ocarine.clear')}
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
                <button onClick={() => audio.playByIndex(i)}>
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
                {button('remove', RiCloseLine, (e) => remove(s, e))}
              </div>
            ))
          ) : panel === 'lyrics' ? (
            <p>{lyrics?.map((line) => line.value).join('\n')}</p>
          ) : (
            <div
              className="oc-art"
              onClickCapture={(event) => {
                if (event.target.closest('a')) set('')
              }}
            >
              <img
                alt=""
                src={
                  track.isRadio
                    ? track.cover
                    : subsonic.getCoverArtUrl(song, 900)
                }
              />
              <h1>{track.name}</h1>
              {artist}
            </div>
          )}
        </aside>
      )}
      <footer className="oc-dock">
        <div className="oc-track">
          {track ? (
            <>
              <button onClick={() => toggle('full')}>
                <img alt={track.name} src={track.cover} />
              </button>
              <span>
                <a
                  href={
                    song?.albumId
                      ? '#/album/' + song.albumId + '/show'
                      : undefined
                  }
                >
                  {track.name}
                </a>
                <small>{artist}</small>
              </span>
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
            {button(
              'shuffle',
              RiShuffleLine,
              () => change(mode === 'shufflePlay' ? 'order' : 'shufflePlay'),
              mode === 'shufflePlay',
            )}
            {button('prev', RiSkipBackFill, () => audio.playPrev())}
            {button(
              playing ? 'pause' : 'play',
              playing ? RiPauseFill : RiPlayFill,
              () => audio.togglePlay(),
            )}
            {button('next', RiSkipForwardFill, () => audio.playNext())}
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
            )}
          </div>
          <Seek audio={audio} track={track} />
        </div>
        <div className="oc-tools">
          {song?.suffix && (
            <small title={t('ocarine.quality')}>{song.suffix}</small>
          )}
          {lyrics?.length > 0 &&
            button(
              'lyrics',
              RiMicLine,
              () => toggle('lyrics'),
              panel === 'lyrics',
            )}
          {button(
            'queue',
            RiPlayListLine,
            () => toggle('queue'),
            panel === 'queue',
          )}
          {button('mute', volume ? RiVolumeUpLine : RiVolumeMuteLine, () => {
            audio.muted = !audio.muted
            if (!audio.volume) {
              audio.volume = 0.5
              audio.muted = false
            }
          })}
          <input
            aria-label={t('ocarine.volume')}
            type="range"
            min="0"
            max="1"
            step=".01"
            disabled={!audio}
            value={volume ?? 1}
            onChange={(e) => {
              audio.muted = false
              audio.volume = +e.target.value
            }}
          />
          {button(
            'full',
            RiFullscreenLine,
            () => toggle('full'),
            panel === 'full',
          )}
        </div>
      </footer>
    </div>
  )
}
