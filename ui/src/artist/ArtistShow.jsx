import { useState, useEffect, useMemo } from 'react'
import { useMediaQuery, withWidth } from '@material-ui/core'
import { useDispatch } from 'react-redux'
import { Link } from 'react-router-dom'
import {
  useShowController,
  ShowContextProvider,
  useRecordContext,
  useShowContext,
  useListContext,
  useDataProvider,
  useTranslate,
  ReferenceManyField,
  Pagination,
  Title as RaTitle,
} from 'react-admin'
import { RiPlayFill } from 'react-icons/ri'
import subsonic from '../subsonic'
import AlbumGridView from '../album/AlbumGridView'
import MobileArtistDetails from './MobileArtistDetails'
import DesktopArtistDetails from './DesktopArtistDetails'
import {
  useAlbumsPerPage,
  useResourceRefresh,
  useScrollRestoration,
  Title,
  DurationField,
  LoveButton,
} from '../common/index.js'
import { CollectionButton } from '../common/CollectionButton'
import { playTracks } from '../actions'
import ArtistActions from './ArtistActions'
import { makeStyles } from '@material-ui/core'

const useStyles = makeStyles(
  (theme) => ({
    actions: {
      width: '100%',
      justifyContent: 'flex-start',
      display: 'flex',
      paddingTop: '0.25em',
      paddingBottom: '0.25em',
      paddingLeft: '1em',
      paddingRight: '1em',
      flexWrap: 'wrap',
      overflowX: 'auto',
      [theme.breakpoints.down('xs')]: {
        paddingLeft: '0.5em',
        paddingRight: '0.5em',
        gap: '0.5em',
        justifyContent: 'space-around',
      },
    },
    actionsContainer: {
      paddingLeft: '.75rem',
      [theme.breakpoints.down('xs')]: {
        padding: '.5rem',
      },
    },
  }),
  {
    name: 'NDArtistShow',
  },
)

const RELEASE_TYPE_ORDER = [
  'album',
  'ep',
  'single',
  'live',
  'compilation',
  'soundtrack',
  'remix',
  'other',
]

function groupAlbums(ids, data, artistId) {
  const albums = (ids || []).map((id) => data?.[id]).filter(Boolean)
  const primary = []
  const appearances = []

  for (const album of albums) {
    const albumArtists = album.participants?.albumartist || []
    const isPrimary = albumArtists.length
      ? albumArtists.some((a) => a.id === artistId)
      : album.albumArtistId === artistId || !album.compilation
    if (isPrimary) primary.push(album)
    else appearances.push(album)
  }

  const byType = new Map()
  for (const album of primary) {
    const raw = album.tags?.releasetype?.[0]?.toLowerCase() || 'album'
    const type = RELEASE_TYPE_ORDER.includes(raw) ? raw : 'other'
    if (!byType.has(type)) byType.set(type, [])
    byType.get(type).push(album)
  }

  const sections = RELEASE_TYPE_ORDER.filter((type) => byType.has(type)).map(
    (type) => ({
      key: type,
      items: byType.get(type),
    }),
  )
  if (appearances.length) {
    sections.push({ key: 'appearances', items: appearances })
  }
  return sections
}

const ArtistDiscography = ({ artistId, ...props }) => {
  const t = useTranslate()
  const listContext = useListContext()
  const { ids, data, loading } = listContext
  const sections = useMemo(
    () => groupAlbums(ids, data, artistId),
    [ids, data, artistId],
  )

  if (loading || !sections.length) {
    return <AlbumGridView {...props} />
  }

  if (sections.length === 1 && sections[0].key === 'album') {
    return <AlbumGridView {...props} />
  }

  return (
    <div className="oc-artist-discography">
      {sections.map((section) => {
        const groupIds = section.items.map((a) => a.id)
        const groupData = Object.fromEntries(
          section.items.map((a) => [a.id, a]),
        )
        return (
          <section key={section.key} className="oc-detail-section">
            <h3 className="oc-detail-heading">
              {t(`ocarine.releaseType.${section.key}`, {
                _: section.key,
              })}
            </h3>
            <AlbumGridView
              {...props}
              ids={groupIds}
              data={groupData}
              loaded={true}
              loading={false}
            />
          </section>
        )
      })}
    </div>
  )
}

const ArtistTopTracks = ({ artist }) => {
  const t = useTranslate()
  const dispatch = useDispatch()
  const dataProvider = useDataProvider()
  const [tracks, setTracks] = useState([])

  useEffect(() => {
    let live = true
    if (!artist?.id) return
    dataProvider
      .getList('song', {
        filter: { artists_id: artist.id, missing: false },
        sort: { field: 'play_count', order: 'DESC' },
        pagination: { page: 1, perPage: 5 },
      })
      .then((res) => {
        if (live) setTracks(res.data || [])
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [artist?.id, dataProvider])

  if (!tracks.length) return null
  const map = Object.fromEntries(tracks.map((tr) => [tr.id, tr]))
  const ids = tracks.map((tr) => tr.id)

  return (
    <section className="oc-detail-section">
      <h3 className="oc-detail-heading">{t('ocarine.topTracks')}</h3>
      <div className="oc-top-tracks">
        {tracks.map((track, idx) => (
          <div
            key={track.id}
            className="oc-pick oc-top-track"
            onClick={() => dispatch(playTracks(map, ids, track.id))}
          >
            <span className="oc-top-rank">{idx + 1}</span>
            <button
              type="button"
              aria-label={t('ocarine.play') + ' ' + track.title}
              onClick={(e) => {
                e.stopPropagation()
                dispatch(playTracks(map, ids, track.id))
              }}
            >
              <span className="oc-thumb">
                <img alt="" src={subsonic.getCoverArtUrl(track, 96)} />
                <RiPlayFill aria-hidden="true" />
              </span>
              <span>
                <b>{track.title}</b>
                <small>{track.album}</small>
              </span>
            </button>
            <span className="oc-top-duration">
              <DurationField record={track} source="duration" />
            </span>
            <CollectionButton record={track} />
            <LoveButton resource="song" record={track} />
          </div>
        ))}
      </div>
    </section>
  )
}

const SimilarArtists = ({ record, artistInfo }) => {
  const t = useTranslate()
  const candidates = useMemo(() => {
    const raw = [
      ...(record?.similarArtists || []),
      ...(artistInfo?.similarArtist || []),
    ]
    const seen = new Set()
    return raw.filter((a) => {
      if (!a?.id || a.id === record?.id || seen.has(a.id)) return false
      seen.add(a.id)
      return true
    })
  }, [record?.id, record?.similarArtists, artistInfo?.similarArtist])

  if (!candidates.length) return null

  return (
    <section className="oc-detail-section">
      <h3 className="oc-detail-heading">{t('ocarine.similarArtists')}</h3>
      <div className="oc-row artist oc-similar-artists">
        {candidates.slice(0, 8).map((a) => (
          <div className="oc-card" key={a.id}>
            <Link to={`/artist/${a.id}/show`}>
              <img
                loading="lazy"
                alt=""
                src={subsonic.getCoverArtUrl(a, 240)}
              />
              <b title={a.name}>{a.name}</b>
            </Link>
          </div>
        ))}
      </div>
    </section>
  )
}

export const ArtistDetails = ({ artistInfo: infoProp, ...props }) => {
  const record = useRecordContext(props)
  const isDesktop = useMediaQuery((theme) => theme.breakpoints.up('sm'), {
    noSsr: true,
  })
  const [fetchedInfo, setFetchedInfo] = useState()
  const artistInfo = infoProp || fetchedInfo

  const biography = artistInfo?.biography || record.biography

  useEffect(() => {
    if (infoProp) return
    subsonic
      .getArtistInfo(record.id)
      .then((resp) => resp.json['subsonic-response'])
      .then((data) => {
        if (data.status === 'ok') {
          setFetchedInfo(data.artistInfo)
        }
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.error('error on artist page', e)
      })
    // Keyed on the record, not its id: a refreshed record must re-fetch, or the stale
    // artistInfo state keeps winning the `||` above.
  }, [record, infoProp])

  const Component = isDesktop ? DesktopArtistDetails : MobileArtistDetails
  return (
    <Component
      artistInfo={artistInfo}
      record={record}
      biography={biography}
      genres={props.genres}
    />
  )
}

const ArtistShowLayout = (props) => {
  const showContext = useShowContext(props)
  const record = useRecordContext()
  const { width } = props
  const [, perPageOptions] = useAlbumsPerPage(width)
  const classes = useStyles()
  const [artistInfo, setArtistInfo] = useState()
  useResourceRefresh('artist', 'album')
  useScrollRestoration(!!record?.id)

  useEffect(() => {
    let live = true
    if (!record?.id) return
    subsonic
      .getArtistInfo(record.id)
      .then((resp) => resp.json['subsonic-response'])
      .then((data) => {
        if (live && data.status === 'ok') {
          setArtistInfo(data.artistInfo)
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [record])

  const maxPerPage = 90
  let perPage = 0
  let pagination = null

  // Use the main credit count instead of total count, as this is a precise measure
  // of the number of albums where the artist is credited as an album artist OR
  // artist
  const count = record?.stats?.['maincredit']?.albumCount || 0

  if (count > maxPerPage) {
    perPage = Math.trunc(maxPerPage / perPageOptions[0]) * perPageOptions[0]
    const rowsPerPageOptions = [1, 2, 3].map((option) =>
      Math.trunc(option * (perPage / 3)),
    )
    // react-admin's Pagination on purpose: the common one would persist 30/60/90 under the album grid's key
    pagination = <Pagination rowsPerPageOptions={rowsPerPageOptions} />
  }

  return (
    <>
      {record && <RaTitle title={<Title subTitle={record.name} />} />}
      {record && <ArtistDetails artistInfo={artistInfo} />}
      {record && (
        <div className={classes.actionsContainer}>
          <ArtistActions record={record} className={classes.actions} />
        </div>
      )}
      {record && <ArtistTopTracks artist={record} />}
      {record && (
        <ReferenceManyField
          {...showContext}
          addLabel={false}
          reference="album"
          target="artist_id"
          sort={{ field: 'max_year', order: 'ASC' }}
          filter={{ artist_id: record?.id }}
          perPage={perPage}
          pagination={pagination}
        >
          <ArtistDiscography artistId={record.id} {...props} />
        </ReferenceManyField>
      )}
      {record && <SimilarArtists record={record} artistInfo={artistInfo} />}
    </>
  )
}

const ArtistShow = withWidth()((props) => {
  const controllerProps = useShowController(props)
  return (
    <ShowContextProvider value={controllerProps}>
      <ArtistShowLayout {...controllerProps} />
    </ShowContextProvider>
  )
})

export default ArtistShow
