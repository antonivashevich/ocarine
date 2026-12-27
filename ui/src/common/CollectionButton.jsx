import { manuallySaved, toggleManualSave } from './collection'
import React, { useState } from 'react'
import {
  useDataProvider,
  useNotify,
  useRefresh,
  useTranslate,
} from 'react-admin'
import {
  RiAddCircleLine,
  RiCheckboxCircleFill,
  RiCheckboxCircleLine,
} from 'react-icons/ri'

export function CollectionButton({ record, onChange }) {
  const provider = useDataProvider()
  const t = useTranslate()
  const notify = useNotify()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  if (!record || record.missing) return null
  const songId = record.mediaFileId || record.id
  const saved = !!record.collected
  const manual = manuallySaved(record)
  const Icon = manual
    ? RiCheckboxCircleFill
    : saved
      ? RiCheckboxCircleLine
      : RiAddCircleLine
  const label = t(
    manual
      ? 'resources.collection.remove'
      : saved
        ? 'resources.collection.saveSeparately'
        : 'resources.collection.add',
  )

  const toggle = async (event) => {
    event.stopPropagation()
    setBusy(true)
    try {
      const { collected, reasons } = await toggleManualSave(
        provider,
        notify,
        songId,
        manual,
      )
      if (onChange) onChange(record, collected, reasons)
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
      aria-pressed={manual ? 'true' : saved ? 'mixed' : 'false'}
      title={label}
      data-saved={saved}
      disabled={busy}
      onClick={toggle}
    >
      <Icon aria-hidden="true" size={21} />
    </button>
  )
}
