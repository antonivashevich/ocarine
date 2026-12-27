import React from 'react'
import PropTypes from 'prop-types'
import { useDispatch } from 'react-redux'
import { useMediaQuery, CircularProgress } from '@material-ui/core'
import { makeStyles } from '@material-ui/core/styles'
import {
  Button,
  TopToolbar,
  sanitizeListRestProps,
  useDataProvider,
  useNotify,
  usePermissions,
  useRefresh,
  useTranslate,
} from 'react-admin'
import ShuffleIcon from '@material-ui/icons/Shuffle'
import LibraryMusicIcon from '@material-ui/icons/LibraryMusic'
import PlayArrowIcon from '@material-ui/icons/PlayArrow'
import ShareIcon from '@material-ui/icons/Share'
import CloudDownloadOutlinedIcon from '@material-ui/icons/CloudDownloadOutlined'
import { IoIosRadio } from 'react-icons/io'
import { MdRefresh } from 'react-icons/md'
import { playShuffle, playTopSongs } from './actions.js'
import { playSimilar } from '../common/playbackActions.js'
import {
  openShareMenu,
  openDownloadMenu,
  DOWNLOAD_MENU_ARTIST,
} from '../actions'
import config from '../config'
import { formatBytes } from '../utils'
import { artistDownloadSize } from '../common/artist'
import { ActionOverflowMenu } from '../common/ActionOverflowMenu'
import { useRefreshMetadata } from '../common/useRefreshMetadata'

const useStyles = makeStyles((theme) => ({
  toolbar: {
    minHeight: 'auto',
    padding: '0 !important',
    background: 'transparent',
    boxShadow: 'none',
    alignItems: 'center',
    '& .MuiToolbar-root': {
      minHeight: 'auto',
      padding: '0 !important',
      background: 'transparent',
    },
  },
  button: {
    [theme.breakpoints.down('xs')]: {
      minWidth: 'auto',
      padding: '8px 12px',
      fontSize: '0.75rem',
      '& .MuiButton-startIcon': {
        marginRight: '4px',
      },
    },
  },
  radioIcon: {
    [theme.breakpoints.down('xs')]: {
      fontSize: '1.5rem',
    },
  },
}))

const LoadingButton = ({ loading, icon, ...rest }) => (
  <Button {...rest}>
    {loading ? <CircularProgress size={20} color="inherit" /> : icon}
  </Button>
)

const ArtistActions = ({ className, record, ...rest }) => {
  const dispatch = useDispatch()
  const translate = useTranslate()
  const dataProvider = useDataProvider()
  const notify = useNotify()
  const { permissions } = usePermissions()
  const refreshMetadata = useRefreshMetadata()
  const classes = useStyles()
  const isMobile = useMediaQuery((theme) => theme.breakpoints.down('xs'))
  const [loadingAction, setLoadingAction] = React.useState(null)
  const isLoading = !!loadingAction

  const refresh = useRefresh()
  const toggleFollow = async () => {
    setLoadingAction('follow')
    try {
      await dataProvider.setReleaseFollow(record.id, !record.followingReleases)
      refresh()
    } catch {
      notify('ra.page.error', 'warning')
    } finally {
      setLoadingAction(null)
    }
  }

  const albumArtistSize = artistDownloadSize(record)
  const hasAlbumArtistContent = Boolean(albumArtistSize)

  const handlePlay = React.useCallback(async () => {
    setLoadingAction('play')
    try {
      await playTopSongs(dataProvider, dispatch, notify, record.name)
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Error fetching top songs for artist:', e)
      notify('ra.page.error', 'warning')
    } finally {
      setLoadingAction(null)
    }
  }, [dataProvider, dispatch, notify, record])

  const handleShuffle = React.useCallback(async () => {
    setLoadingAction('shuffle')
    try {
      await playShuffle(dataProvider, dispatch, record.id)
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Error fetching songs for shuffle:', e)
      notify('ra.page.error', 'warning')
    } finally {
      setLoadingAction(null)
    }
  }, [dataProvider, dispatch, record, notify])

  const handleRadio = React.useCallback(async () => {
    setLoadingAction('radio')
    try {
      await playSimilar(dataProvider, dispatch, notify, record.id)
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Error starting radio for artist:', e)
      notify('ra.page.error', 'warning')
    } finally {
      setLoadingAction(null)
    }
  }, [dataProvider, dispatch, notify, record])

  const handleShare = React.useCallback(() => {
    dispatch(openShareMenu([record.id], 'artist', record.name))
  }, [dispatch, record])

  const handleDownload = React.useCallback(() => {
    dispatch(openDownloadMenu(record, DOWNLOAD_MENU_ARTIST))
  }, [dispatch, record])

  const overflowItems = [
    {
      key: 'radio',
      label: translate('resources.artist.actions.radio'),
      icon: <IoIosRadio className={classes.radioIcon} />,
      onClick: handleRadio,
      disabled: isLoading,
    },
    config.enableSharing &&
      hasAlbumArtistContent && {
        key: 'share',
        label: translate('ra.action.share'),
        icon: <ShareIcon fontSize="small" />,
        onClick: handleShare,
      },
    config.enableDownloads &&
      hasAlbumArtistContent && {
        key: 'download',
        label: `${translate('ra.action.download')} (${formatBytes(
          albumArtistSize,
        )})`,
        icon: <CloudDownloadOutlinedIcon fontSize="small" />,
        onClick: handleDownload,
      },
    permissions === 'admin' &&
      record?.id && {
        key: 'refresh',
        label: translate('resources.album.actions.refresh'),
        icon: <MdRefresh size={20} />,
        onClick: () => refreshMetadata('artist', record.id),
      },
  ]

  return (
    <TopToolbar
      className={`${className} ${classes.toolbar}`}
      {...sanitizeListRestProps(rest)}
    >
      <LoadingButton
        onClick={handlePlay}
        label={translate('resources.artist.actions.topSongs')}
        className={classes.button}
        size={isMobile ? 'small' : 'medium'}
        disabled={isLoading}
        loading={loadingAction === 'play'}
        icon={<PlayArrowIcon />}
      />
      <LoadingButton
        onClick={handleShuffle}
        label={translate('resources.artist.actions.shuffle')}
        className={classes.button}
        size={isMobile ? 'small' : 'medium'}
        disabled={isLoading}
        loading={loadingAction === 'shuffle'}
        icon={<ShuffleIcon />}
      />
      <LoadingButton
        onClick={toggleFollow}
        aria-pressed={!!record.followingReleases}
        label={translate(
          record.followingReleases
            ? 'ocarine.stopFollowing'
            : 'ocarine.saveReleases',
        )}
        className={classes.button}
        disabled={isLoading}
        loading={loadingAction === 'follow'}
        icon={<LibraryMusicIcon />}
      />
      <ActionOverflowMenu items={overflowItems} disabled={isLoading} />
    </TopToolbar>
  )
}

ArtistActions.propTypes = {
  className: PropTypes.string,
  record: PropTypes.object.isRequired,
}

ArtistActions.defaultProps = {
  className: '',
}

export default ArtistActions
