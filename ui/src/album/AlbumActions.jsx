import React from 'react'
import PropTypes from 'prop-types'
import { useDispatch } from 'react-redux'
import {
  Button,
  sanitizeListRestProps,
  TopToolbar,
  useDataProvider,
  useNotify,
  usePermissions,
  useRecordContext,
  useTranslate,
} from 'react-admin'
import { useMediaQuery, makeStyles } from '@material-ui/core'
import PlayArrowIcon from '@material-ui/icons/PlayArrow'
import ShuffleIcon from '@material-ui/icons/Shuffle'
import CloudDownloadOutlinedIcon from '@material-ui/icons/CloudDownloadOutlined'
import { IoIosRadio } from 'react-icons/io'
import { MdRefresh } from 'react-icons/md'
import { RiPlayListAddFill, RiPlayList2Fill } from 'react-icons/ri'
import PlaylistAddIcon from '@material-ui/icons/PlaylistAdd'
import ShareIcon from '@material-ui/icons/Share'
import {
  playNext,
  addTracks,
  playTracks,
  shuffleTracks,
  openAddToPlaylist,
  openDownloadMenu,
  DOWNLOAD_MENU_ALBUM,
  openShareMenu,
} from '../actions'
import { formatBytes } from '../utils'
import config from '../config'
import { ToggleFieldsMenu } from '../common'
import { ActionOverflowMenu } from '../common/ActionOverflowMenu'
import { useRefreshMetadata } from '../common/useRefreshMetadata'
import { playSimilar } from '../common/playbackActions'

const useStyles = makeStyles({
  toolbar: { display: 'flex', justifyContent: 'space-between', width: '100%' },
})

const AlbumButton = ({ children, ...rest }) => {
  const record = useRecordContext(rest) || {}
  return (
    <Button {...rest} disabled={record.missing}>
      {children}
    </Button>
  )
}

const AlbumActions = ({
  className,
  ids,
  data,
  record,
  permanentFilter,
  ...rest
}) => {
  const dispatch = useDispatch()
  const translate = useTranslate()
  const dataProvider = useDataProvider()
  const notify = useNotify()
  const { permissions } = usePermissions()
  const refreshMetadata = useRefreshMetadata()
  const classes = useStyles()
  const isDesktop = useMediaQuery((theme) => theme.breakpoints.up('md'))
  const isNotSmall = useMediaQuery((theme) => theme.breakpoints.up('sm'))

  const handlePlay = React.useCallback(() => {
    dispatch(playTracks(data, ids))
  }, [dispatch, data, ids])

  const handlePlayNext = React.useCallback(() => {
    dispatch(playNext(data, ids))
  }, [dispatch, data, ids])

  const handlePlayLater = React.useCallback(() => {
    dispatch(addTracks(data, ids))
  }, [dispatch, data, ids])

  const handleShuffle = React.useCallback(() => {
    dispatch(shuffleTracks(data, ids))
  }, [dispatch, data, ids])

  const handleAddToPlaylist = React.useCallback(() => {
    const selectedIds = ids.filter((id) => !data[id].missing)
    dispatch(openAddToPlaylist({ selectedIds }))
  }, [dispatch, data, ids])

  const handleShare = React.useCallback(() => {
    dispatch(openShareMenu([record.id], 'album', record.name))
  }, [dispatch, record])

  const handleDownload = React.useCallback(() => {
    dispatch(openDownloadMenu(record, DOWNLOAD_MENU_ALBUM))
  }, [dispatch, record])

  const handleRadio = React.useCallback(() => {
    playSimilar(dataProvider, dispatch, notify, record.id, {
      albumGenres: [
        ...new Set(
          [
            ...(record.genres || []).map((g) => g.genre),
            record.genre,
            ...(ids || []).map((id) => data?.[id]?.genre),
          ].filter(Boolean),
        ),
      ].slice(0, 100),
      artistId:
        record.albumArtistId || record.artistId || data?.[ids?.[0]]?.artistId,
    }).catch(() => notify('ra.page.error', 'warning'))
  }, [dataProvider, dispatch, notify, record, data, ids])

  const overflowItems = [
    {
      key: 'playNext',
      label: translate('resources.album.actions.playNext'),
      icon: <RiPlayList2Fill />,
      onClick: handlePlayNext,
      disabled: record.missing,
    },
    {
      key: 'addToQueue',
      label: translate('resources.album.actions.addToQueue'),
      icon: <RiPlayListAddFill />,
      onClick: handlePlayLater,
      disabled: record.missing,
    },
    {
      key: 'addToPlaylist',
      label: translate('resources.album.actions.addToPlaylist'),
      icon: <PlaylistAddIcon fontSize="small" />,
      onClick: handleAddToPlaylist,
      disabled: record.missing,
    },
    config.enableSharing && {
      key: 'share',
      label: translate('ra.action.share'),
      icon: <ShareIcon fontSize="small" />,
      onClick: handleShare,
      disabled: record.missing,
    },
    config.enableDownloads && {
      key: 'download',
      label:
        translate('ra.action.download') +
        (isDesktop ? ` (${formatBytes(record.size)})` : ''),
      icon: <CloudDownloadOutlinedIcon fontSize="small" />,
      onClick: handleDownload,
      disabled: record.missing,
    },
    permissions === 'admin' &&
      record?.id && {
        key: 'refresh',
        label: translate('resources.album.actions.refresh'),
        icon: <MdRefresh size={20} />,
        onClick: () => refreshMetadata('album', record.id),
      },
  ]

  return (
    <TopToolbar className={className} {...sanitizeListRestProps(rest)}>
      <div className={classes.toolbar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <AlbumButton
            onClick={handlePlay}
            label={translate('resources.album.actions.playAll')}
          >
            <PlayArrowIcon />
          </AlbumButton>
          <AlbumButton
            onClick={handleShuffle}
            label={translate('resources.album.actions.shuffle')}
          >
            <ShuffleIcon />
          </AlbumButton>
          {ids?.length > 0 && (
            <AlbumButton
              onClick={handleRadio}
              label={translate('resources.artist.actions.radio')}
            >
              <IoIosRadio />
            </AlbumButton>
          )}
          <ActionOverflowMenu items={overflowItems} />
        </div>
        <div>{isNotSmall && <ToggleFieldsMenu resource="albumSong" />}</div>
      </div>
    </TopToolbar>
  )
}

AlbumActions.propTypes = {
  record: PropTypes.object.isRequired,
  selectedIds: PropTypes.arrayOf(PropTypes.number),
}

AlbumActions.defaultProps = {
  record: {},
  selectedIds: [],
}

export default AlbumActions
