import React from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useTranslate } from 'react-admin'
import { RiPlayFill } from 'react-icons/ri'
import { setTrack } from '../actions'
import { ArtistLinkField } from '../common/ArtistLinkField'
import { SongTitleField } from '../common/SongTitleField'
import subsonic from '../subsonic'

export function TrackTitle({ record, ...props }) {
  const dispatch = useDispatch()
  const t = useTranslate()
  const separateArtist = useSelector(
    (s) => s.settings.toggleableFields?.song?.artist,
  )
  if (!record) return null
  return (
    <div className="oc-track-title">
      <button
        type="button"
        disabled={record.missing}
        aria-label={t('ocarine.play') + ' ' + record.title}
        onClick={(event) => {
          event.stopPropagation()
          dispatch(setTrack(record))
        }}
      >
        <RiPlayFill aria-hidden="true" size={20} />
      </button>
      <img
        alt=""
        loading="lazy"
        width="42"
        height="42"
        src={subsonic.getCoverArtUrl(record, 96)}
      />
      <div>
        <div title={record.title}>
          <SongTitleField {...props} record={record} />
        </div>
        {!separateArtist && (
          <small>
            <ArtistLinkField source="artist" record={record} />
          </small>
        )}
      </div>
    </div>
  )
}
