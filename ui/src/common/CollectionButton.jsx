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
  const songId = record.mediaFileId || record.id
  const saved = !!record.collected
  const reasons = record.collectionReasons || []
  const manualOnly =
    !reasons.length || (reasons.length === 1 && reasons[0] === 'manual')
  const keptByLike = saved && !reasons.includes('manual') && reasons.length > 0
  const Icon = saved ? RiCheckboxCircleFill : RiAddCircleLine
  const label = t(
    keptByLike
      ? 'resources.collection.savedByLike'
      : saved
        ? 'resources.collection.remove'
        : 'resources.collection.add',
  )

  const toggle = async (event) => {
    event.stopPropagation()
    setBusy(true)
    try {
      const res = await provider.setCollected(songId, !saved)
      const stillCollected =
        res?.data?.collected !== undefined ? !!res.data.collected : !saved
      if (saved && stillCollected && !manualOnly) {
        notify('resources.collection.retainedByLike', 'info')
      } else {
        notify(
          stillCollected
            ? 'resources.collection.added'
            : 'resources.collection.removed',
          'info',
        )
      }
      if (onChange) onChange(record, stillCollected, res?.data?.reasons)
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
