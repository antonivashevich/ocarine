export const manuallySaved = (record) =>
  record?.collectionReasons?.length
    ? record.collectionReasons.includes('manual')
    : !!record?.collected

export async function toggleManualSave(provider, notify, songId, manual) {
  const { data } = await provider.setCollected(songId, !manual)
  const collected = data?.collected ?? !manual
  notify(
    manual && collected
      ? 'resources.collection.retainedByLike'
      : collected
        ? 'resources.collection.added'
        : 'resources.collection.removed',
    'info',
  )
  return { collected, reasons: data?.reasons }
}
