import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ReferenceManyField,
  ShowContextProvider,
  useDataProvider,
  useListContext,
  useShowContext,
  useShowController,
  useTranslate,
  Title as RaTitle,
} from 'react-admin'
import { makeStyles } from '@material-ui/core/styles'
import AlbumSongs from './AlbumSongs'
import AlbumDetails from './AlbumDetails'
import AlbumActions from './AlbumActions'
import { PlayButton } from '../common/PlayButton'
import { useResourceRefresh, useScrollRestoration, Title } from '../common'
import subsonic from '../subsonic'

const useStyles = makeStyles(
  () => ({
    albumActions: {
      width: '100%',
    },
  }),
  {
    name: 'NDAlbumShow',
  },
)

function summarizeQuality(ids, data, t) {
  const tracks = (ids || []).map((id) => data?.[id]).filter(Boolean)
  if (!tracks.length) return ''
  const suffixes = [
    ...new Set(tracks.map((t) => t.suffix?.toUpperCase()).filter(Boolean)),
  ]
  const sampleRates = tracks.map((t) => t.sampleRate).filter(Boolean)
  const bitDepths = tracks.map((t) => t.bitDepth).filter(Boolean)
  const bitRates = tracks.map((t) => t.bitRate).filter(Boolean)
  const parts = []
  if (suffixes.length) parts.push(suffixes.slice(0, 2).join(' / '))
  if (bitDepths.length)
    parts.push(t('ocarine.bitDepth', { depth: Math.max(...bitDepths) }))
  if (sampleRates.length)
    parts.push(
      t('ocarine.sampleRate', { rate: Math.max(...sampleRates) / 1000 }),
    )
  else if (bitRates.length)
    parts.push(t('ocarine.bitrate', { rate: Math.max(...bitRates) }))
  return parts.join(' · ')
}

const AlbumDetailsWithQuality = ({ context, record }) => {
  const { ids, data } = useListContext()
  const qualitySummary = summarizeQuality(ids, data, useTranslate())
  return (
    <AlbumDetails
      {...context}
      record={record}
      qualitySummary={qualitySummary}
    />
  )
}

const RelatedAlbums = ({ record }) => {
  const t = useTranslate()
  const dataProvider = useDataProvider()
  const [albums, setAlbums] = useState([])

  useEffect(() => {
    let live = true
    const artistId =
      record?.albumArtistId || record?.participants?.albumartist?.[0]?.id
    if (!artistId) return
    dataProvider
      .getList('album', {
        filter: { artist_id: artistId, missing: false, recommended: true },
        sort: { field: 'max_year', order: 'DESC' },
        pagination: { page: 1, perPage: 9 },
      })
      .then((res) => {
        if (live) {
          setAlbums(
            (res.data || []).filter((a) => a.id !== record.id).slice(0, 8),
          )
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [record?.id, record?.albumArtistId, record?.participants, dataProvider])

  if (!albums.length) return null

  return (
    <section className="oc-detail-section">
      <h3 className="oc-detail-heading">{t('ocarine.relatedAlbums')}</h3>
      <div className="oc-row album">
        {albums.map((a) => (
          <div className="oc-card" key={a.id}>
            <Link to={`/album/${a.id}/show`}>
              <img
                loading="lazy"
                alt=""
                src={subsonic.getCoverArtUrl(a, 300)}
              />
              <b title={a.name}>{a.name}</b>
              <small>
                {[a.year, a.albumArtist || a.artist]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </Link>
            <PlayButton record={a} className="oc-album-play" />
          </div>
        ))}
      </div>
    </section>
  )
}

const AlbumShowLayout = (props) => {
  const { loading, ...context } = useShowContext(props)
  const { record } = context
  const classes = useStyles()
  useResourceRefresh('album', 'song')
  useScrollRestoration(!!record?.id)

  return (
    <>
      {record && <RaTitle title={<Title subTitle={record.name} />} />}
      {record && (
        <ReferenceManyField
          {...context}
          addLabel={false}
          reference="song"
          target="album_id"
          sort={{ field: 'album', order: 'ASC' }}
          perPage={0}
          pagination={null}
        >
          <>
            <AlbumDetailsWithQuality context={context} record={record} />
            <AlbumSongs
              resource={'song'}
              exporter={false}
              album={record}
              actions={
                <AlbumActions
                  className={classes.albumActions}
                  record={record}
                />
              }
            />
          </>
        </ReferenceManyField>
      )}
      {record && <RelatedAlbums record={record} />}
    </>
  )
}

const AlbumShow = (props) => {
  const controllerProps = useShowController(props)
  return (
    <ShowContextProvider value={controllerProps}>
      <AlbumShowLayout {...props} {...controllerProps} />
    </ShowContextProvider>
  )
}

export default AlbumShow
