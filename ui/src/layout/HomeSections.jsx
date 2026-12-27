import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
} from '@material-ui/core'
import {
  RiArrowUpLine,
  RiArrowDownLine,
  RiCloseLine,
  RiLayoutGridLine,
} from 'react-icons/ri'
import { useTranslate } from 'react-admin'

function readLayout(key, defaults) {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved?.order) && Array.isArray(saved.hidden)) {
      const order = [...new Set([...saved.order, ...defaults])].filter((id) =>
        defaults.includes(id),
      )
      return { order, hidden: saved.hidden }
    }
  } catch {
    // Invalid browser data must not prevent playback.
  }
  return { order: defaults, hidden: [] }
}

export default function HomeSections({ user, shelves, children }) {
  const t = useTranslate()
  const key = 'ocarine.home.' + user
  const [layout, setLayout] = useState(() =>
    readLayout(key, Object.keys(shelves)),
  )
  const [editing, edit] = useState(false)
  const { order, hidden } = layout
  const update = (next) => {
    setLayout(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Keep session edits usable if browser storage is full.
    }
  }
  const move = (from, to) => {
    const next = [...order]
    next.splice(to, 0, ...next.splice(from, 1))
    update({ ...layout, order: next })
  }

  return (
    <>
      <div className="oc-home-head">
        <strong>
          {t('ocarine.welcome', { name: localStorage.getItem('name') || user })}
        </strong>
        <button
          title={t('ocarine.customize')}
          aria-label={t('ocarine.customize')}
          onClick={() => edit(true)}
        >
          <RiLayoutGridLine size={17} aria-hidden="true" />
          {t('ocarine.customize')}
        </button>
      </div>
      {children}
      {order.filter((id) => !hidden.includes(id)).map((id) => shelves[id])}
      <Dialog
        open={editing}
        onClose={() => edit(false)}
        fullWidth
        maxWidth="xs"
        aria-labelledby="oc-edit-title"
      >
        <DialogTitle
          id="oc-edit-title"
          disableTypography
          className="oc-edit-heading"
        >
          {t('ocarine.customize')}
          <IconButton
            aria-label={t('ocarine.close')}
            onClick={() => edit(false)}
          >
            <RiCloseLine />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {order.map((id, i) => {
            const label = t('ocarine.' + shelves[id].props.title)
            return (
              <div key={id} className="oc-edit-row">
                <label>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(id)}
                    onChange={(e) =>
                      update({
                        ...layout,
                        hidden: e.target.checked
                          ? hidden.filter((x) => x !== id)
                          : [...hidden, id],
                      })
                    }
                  />
                  {label}
                </label>
                <IconButton
                  aria-label={t('ocarine.up') + ' ' + label}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <RiArrowUpLine size={19} />
                </IconButton>
                <IconButton
                  aria-label={t('ocarine.down') + ' ' + label}
                  disabled={i === order.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <RiArrowDownLine size={19} />
                </IconButton>
              </div>
            )
          })}
        </DialogContent>
      </Dialog>
    </>
  )
}
