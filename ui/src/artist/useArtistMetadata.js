import { useTranslate } from 'react-admin'

export function useArtistMetadata(record, genres) {
  const t = useTranslate()
  return [
    record.albumCount > 0 &&
      t('ocarine.albumCount', { smart_count: record.albumCount }),
    record.songCount > 0 &&
      t('ocarine.trackCount', { smart_count: record.songCount }),
    record.playCount > 0 &&
      t('ocarine.playCount', { smart_count: record.playCount }),
    ...genres,
  ].filter(Boolean)
}
