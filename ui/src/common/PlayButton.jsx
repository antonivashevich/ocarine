import React from 'react'
import PropTypes from 'prop-types'
import PlayArrowIcon from '@material-ui/icons/PlayArrow'
import { IconButton } from '@material-ui/core'
import { useDispatch } from 'react-redux'
import { useDataProvider, useNotify, useTranslate } from 'react-admin'
import { playTracks } from '../actions'

export const PlayButton = ({ record, size, className, artist = false }) => {
  const dataProvider = useDataProvider()
  const dispatch = useDispatch()
  const notify = useNotify()
  const t = useTranslate()
  const play = async () => {
    try {
      const { data } = await dataProvider.getList('song', {
        pagination: { page: 1, perPage: artist ? 200 : -1 },
        sort: { field: 'album', order: 'ASC' },
        filter: artist
          ? { artists_id: record.id, recommended: true, missing: false }
          : {
              album_id: record.id,
              disc_number: record.discNumber,
              recommended: true,
              missing: false,
            },
      })
      if (!data.length) return notify('ocarine.noTracks', 'info')
      dispatch(
        playTracks(
          Object.fromEntries(data.map((song) => [song.id, song])),
          data.map((song) => song.id),
        ),
      )
    } catch {
      notify('ra.page.error', 'warning')
    }
  }

  return (
    <IconButton
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        play()
      }}
      aria-label={[t('ocarine.play'), record.name].filter(Boolean).join(' ')}
      className={className}
      size={size}
    >
      <PlayArrowIcon fontSize={size} />
    </IconButton>
  )
}

PlayButton.propTypes = {
  record: PropTypes.object.isRequired,
  artist: PropTypes.bool,
  size: PropTypes.string,
  className: PropTypes.string,
}

PlayButton.defaultProps = {
  size: 'small',
}
