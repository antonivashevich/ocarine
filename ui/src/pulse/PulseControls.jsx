import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Slider,
  TextField,
} from '@material-ui/core'
import { Autocomplete } from '@material-ui/lab'
import { useDataProvider, useTranslate, useNotify } from 'react-admin'
import { useDispatch } from 'react-redux'
import {
  RiShuffleLine,
  RiPlayFill,
  RiEqualizerLine,
  RiHistoryLine,
  RiThumbUpLine,
  RiThumbDownLine,
  RiVoiceprintLine,
} from 'react-icons/ri'
import { modes, defaults, preferences, savePreferences } from './session'
import { playPulse } from './playback'
import './pulse.css'

function ArtistPicker({ value, change, label, initial }) {
  const provider = useDataProvider()
  const [input, type] = useState('')
  const [options, set] = useState(initial)
  useEffect(() => {
    let live = true
    if (!input) {
      set(initial)
      return
    }
    const timer = setTimeout(
      () =>
        provider
          .getList('artist', {
            filter: { name: input, missing: false },
            pagination: { page: 1, perPage: 20 },
            sort: { field: 'name', order: 'ASC' },
          })
          .then(({ data }) => {
            if (live) set(data)
          })
          .catch(() => {}),
      220,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [provider, input, initial])
  return (
    <Autocomplete
      multiple
      options={options}
      value={value}
      getOptionLabel={(a) => a.name}
      getOptionSelected={(a, b) => a.id === b.id}
      onInputChange={(_, v) => type(v)}
      onChange={(_, v) => change(v.map(({ id, name }) => ({ id, name })))}
      renderInput={(params) => (
        <TextField {...params} variant="outlined" label={label} />
      )}
    />
  )
}

function scheduleHint(mode) {
  if (
    ['daily', 'morning', 'evening', 'focus', 'workout', 'repeats'].includes(
      mode,
    )
  )
    return 'pulse.dailySchedule'
  if (['discovery', 'new', 'nostalgia', 'hidden'].includes(mode))
    return 'pulse.weeklySchedule'
  if (mode === 'monthly') return 'pulse.monthlySchedule'
  return 'pulse.live'
}

function Settings({ draft, artists, genres, onChange }) {
  const t = useTranslate()
  const update = (key, v) => {
    const next = { ...draft, [key]: v }
    onChange(next)
  }
  const select = (key, values) => (
    <TextField
      select
      variant="outlined"
      SelectProps={{ native: true }}
      InputLabelProps={{ shrink: true }}
      label={t('pulse.' + key)}
      value={draft[key]}
      onChange={(e) => update(key, e.target.value)}
    >
      {values.map((v) => (
        <option key={v} value={v}>
          {t('pulse.' + (v || 'any'))}
        </option>
      ))}
    </TextField>
  )
  const tags = (key) => (
    <Autocomplete
      multiple
      freeSolo
      options={genres}
      value={draft[key]}
      onChange={(_, v) => update(key, v)}
      renderInput={(params) => (
        <TextField {...params} variant="outlined" label={t('pulse.' + key)} />
      )}
    />
  )
  return (
    <div className="oc-pulse-settings">
      <ArtistPicker
        value={draft.artists}
        initial={artists}
        label={t('pulse.artists')}
        change={(v) => update('artists', v)}
      />
      {tags('genres')}
      <div className="oc-pulse-split">
        {select('mode', modes)}
        {select('activity', ['', 'focus', 'workout'])}
      </div>
      <div>
        <div className="oc-pulse-ratio">
          <span>{t('pulse.familiar', { n: draft.familiarity })}</span>
          <span>{t('pulse.unfamiliar', { n: 100 - draft.familiarity })}</span>
        </div>
        <Slider
          aria-label={t('pulse.familiarity')}
          value={draft.familiarity}
          step={5}
          onChange={(_, v) => update('familiarity', v)}
        />
      </div>
      <details>
        <summary>{t('pulse.filters')}</summary>
        <div className="oc-pulse-settings">
          {['genre', 'language', 'mood'].map((key) => (
            <TextField
              key={key}
              variant="outlined"
              label={t('pulse.' + key)}
              value={draft[key]}
              onChange={(e) => update(key, e.target.value)}
            />
          ))}
          <ArtistPicker
            value={draft.excludeArtists}
            initial={artists}
            label={t('pulse.excludeArtists')}
            change={(v) => update('excludeArtists', v)}
          />
          {tags('excludeGenres')}
        </div>
      </details>
    </div>
  )
}

function Feedback({ id, weight = 0, onChange }) {
  const t = useTranslate(),
    provider = useDataProvider(),
    notify = useNotify()
  const [busy, set] = useState(false)
  const vote = async (value) => {
    set(true)
    const next = value === weight ? 0 : value
    try {
      await provider.pulseEvent(
        id,
        next > 0 ? 'more' : next < 0 ? 'less' : 'neutral',
      )
      onChange(next)
    } catch {
      notify('ra.page.error', 'warning')
    } finally {
      set(false)
    }
  }
  return (
    <div className="oc-feedback">
      {[8, -8].map((v) => {
        const label = t(v > 0 ? 'pulse.more' : 'pulse.less')
        return (
          <button
            key={v}
            disabled={busy}
            title={label}
            aria-label={label}
            aria-pressed={weight === v}
            onClick={() => vote(v)}
          >
            {v > 0 ? <RiThumbUpLine /> : <RiThumbDownLine />}
          </button>
        )
      })}
    </div>
  )
}

function History({ start }) {
  const provider = useDataProvider(),
    t = useTranslate()
  const [items, set] = useState(null)
  useEffect(() => {
    let live = true
    provider
      .pulseHistory()
      .then(({ data }) => {
        if (live) set(data)
      })
      .catch(() => {
        if (live) set(false)
      })
    return () => {
      live = false
    }
  }, [provider])
  if (!items?.length)
    return (
      <p>
        {t(
          items === null
            ? 'ra.page.loading'
            : items === false
              ? 'ra.page.error'
              : 'pulse.noHistory',
        )}
      </p>
    )
  return items.map((item) => (
    <div className="oc-pulse-event" key={item.id + '-' + item.started}>
      <div>
        <b>{item.title}</b>
        <small>
          {item.artist} · {new Date(item.started * 1000).toLocaleString()}
        </small>
      </div>
      <Feedback
        id={item.id}
        weight={item.feedback}
        onChange={(weight) =>
          set((rows) =>
            rows.map((r) =>
              r.id === item.id ? { ...r, feedback: weight } : r,
            ),
          )
        }
      />
      <button
        title={t('pulse.seed')}
        aria-label={t('pulse.seed')}
        onClick={() => start(item.id)}
      >
        <RiVoiceprintLine />
      </button>
    </div>
  ))
}

export default function PulseControls({ artists, genres, empty }) {
  const t = useTranslate(),
    notify = useNotify(),
    provider = useDataProvider(),
    dispatch = useDispatch()
  const [panel, show] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(() => preferences() || defaults)
  const [shuffle, setShuffle] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const start = async (settings, random = false, seed = '') => {
    if (busy) return
    setBusy(true)
    setExhausted(false)
    try {
      const ok = await playPulse(provider, dispatch, settings, random, seed)
      setExhausted(!ok)
      show('')
    } catch {
      notify('ra.page.error', 'warning')
    } finally {
      setBusy(false)
    }
  }
  const open = (random, edit = false) => {
    const saved = preferences()
    if (saved && !edit) return start(saved, random)
    setDraft(saved || defaults)
    setShuffle(random)
    show(saved ? 'settings' : 'welcome')
  }
  const save = (settings) => {
    try {
      savePreferences(settings)
    } catch {
      notify('ra.page.error', 'warning')
    }
    start(settings, shuffle)
  }
  return (
    <>
      <button disabled={empty || busy} onClick={() => open(false)}>
        <RiPlayFill size={23} />
        {t('ocarine.playPulse')}
      </button>
      <button
        disabled={empty || busy}
        aria-label={t('ocarine.shuffle')}
        title={t('ocarine.shuffle')}
        onClick={() => open(true)}
      >
        <RiShuffleLine size={20} />
      </button>
      <div className="oc-pulse-links">
        <button onClick={() => open(false, true)}>
          <RiEqualizerLine />
          {t('pulse.settings')}
        </button>
        <button onClick={() => show('history')}>
          <RiHistoryLine />
          {t('pulse.history')}
        </button>
      </div>
      {exhausted && (
        <div role="status" className="oc-pulse-empty">
          {t('pulse.exhausted')}
        </div>
      )}
      <Dialog
        open={!!panel}
        onClose={() => show('')}
        fullWidth
        maxWidth="sm"
        aria-labelledby="pulse-heading"
      >
        <DialogTitle id="pulse-heading">
          {t('pulse.' + (panel || 'settings'))}
        </DialogTitle>
        <DialogContent dividers>
          {panel === 'history' ? (
            <History
              start={(id) =>
                start(
                  { ...(preferences() || defaults), mode: 'pulse' },
                  false,
                  id,
                )
              }
            />
          ) : (
            <>
              <p className="oc-pulse-hint">
                {t(
                  panel === 'welcome' ? 'pulse.hint' : scheduleHint(draft.mode),
                )}
              </p>
              <Settings
                draft={draft}
                artists={artists}
                genres={genres}
                onChange={setDraft}
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => show('')}>{t('ocarine.close')}</Button>
          {panel === 'welcome' && (
            <Button disabled={busy} onClick={() => save(defaults)}>
              {t('pulse.skip')}
            </Button>
          )}
          {panel !== 'history' && (
            <Button
              disabled={busy}
              variant="contained"
              color="primary"
              onClick={() => save(draft)}
            >
              {t('ocarine.playPulse')}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  )
}
