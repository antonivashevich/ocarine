import React, { useState } from 'react'
import {
  useDataProvider,
  useNotify,
  useRefresh,
  useTranslate,
} from 'react-admin'
import { RiAddCircleLine, RiCheckboxCircleFill } from 'react-icons/ri'

export function CollectionButton({ record, onChange }) {
  const provider = useDataProvider()
  const t = useTranslate()
  const notify = useNotify()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  if (!record || record.missing) return null
  const saved = !!record.collected
  const Icon = saved ? RiCheckboxCircleFill : RiAddCircleLine
  const label = t(
    saved ? 'resources.collection.remove' : 'resources.collection.add',
  )

  const toggle = async (event) => {
    event.stopPropagation()
    setBusy(true)
    try {
      await provider.setCollected(record.id, !saved)
      notify(
        saved ? 'resources.collection.removed' : 'resources.collection.added',
        'info',
      )
      if (onChange) onChange(record, !saved)
      else refresh()
    } catch {
      notify('ra.page.error', 'warning')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className="oc-collect"
      aria-label={label}
      title={label}
      data-saved={saved}
      disabled={busy}
      onClick={toggle}
    >
      <Icon aria-hidden="true" size={21} />
    </button>
  )
}
