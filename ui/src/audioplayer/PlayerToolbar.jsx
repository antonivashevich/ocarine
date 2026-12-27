import React, { useCallback } from 'react'
import { useDispatch } from 'react-redux'
import {
  useGetOne,
  useNotify,
  useDataProvider,
  useTranslate,
} from 'react-admin'
import { GlobalHotKeys } from 'react-hotkeys'
import IconButton from '@material-ui/core/IconButton'
import { useMediaQuery } from '@material-ui/core'
import { RiSaveLine, RiVoiceprintLine } from 'react-icons/ri'
import { LoveButton, useToggleLove } from '../common'
import { openSaveQueueDialog } from '../actions'
import { playPulse } from '../pulse/playback'
import { preferences, defaults } from '../pulse/session'
import { keyMap } from '../hotkeys'
import { makeStyles } from '@material-ui/core/styles'

const useStyles = makeStyles(() => ({
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: '0.5rem',
    listStyle: 'none',
    padding: 0,
    margin: 0,
  },
  mobileListItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    listStyle: 'none',
    padding: 0,
    margin: 0,
    height: 40,
  },
  button: {
    width: '2.5rem',
    height: '2.5rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
  },
  mobileButton: {
    width: 40,
    height: 40,
    padding: 0,
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '20px',
  },
  mobileIcon: {
    fontSize: '18px',
    display: 'flex',
    alignItems: 'center',
  },
}))

const PlayerToolbar = ({ id, isRadio }) => {
  const dispatch = useDispatch()
  const provider = useDataProvider(),
    notify = useNotify(),
    t = useTranslate()
  const seedButton = !isRadio && id && (
    <IconButton
      size="small"
      aria-label={t('pulse.seed')}
      title={t('pulse.seed')}
      onClick={async () => {
        try {
          if (
            !(await playPulse(
              provider,
              dispatch,
              { ...(preferences() || defaults), mode: 'pulse' },
              false,
              id,
            ))
          )
            notify('pulse.exhausted', 'info')
        } catch {
          notify('ra.page.error', 'warning')
        }
      }}
    >
      <RiVoiceprintLine size={19} />
    </IconButton>
  )
  const { data, loading } = useGetOne('song', id, { enabled: !!id && !isRadio })
  const [toggleLove, toggling] = useToggleLove('song', data)
  const isDesktop = useMediaQuery('(min-width:810px)')
  const classes = useStyles()

  const handlers = {
    TOGGLE_LOVE: useCallback(() => toggleLove(), [toggleLove]),
  }

  const handleSaveQueue = useCallback(
    (e) => {
      dispatch(openSaveQueueDialog())
      e.stopPropagation()
    },
    [dispatch],
  )

  const buttonClass = isDesktop ? classes.button : classes.mobileButton
  const listItemClass = isDesktop ? classes.toolbar : classes.mobileListItem

  const saveQueueButton = (
    <IconButton
      size={isDesktop ? 'small' : undefined}
      onClick={handleSaveQueue}
      disabled={isRadio}
      aria-label={t('ocarine.save')}
      title={t('ocarine.save')}
      data-testid="save-queue-button"
      className={buttonClass}
    >
      <RiSaveLine className={!isDesktop ? classes.mobileIcon : undefined} />
    </IconButton>
  )

  const loveButton = (
    <LoveButton
      record={data}
      resource={'song'}
      size={isDesktop ? undefined : 'inherit'}
      disabled={loading || toggling || !id || isRadio}
      className={buttonClass}
    />
  )

  return (
    <>
      <GlobalHotKeys keyMap={keyMap} handlers={handlers} allowChanges />
      {isDesktop ? (
        <li className={`${listItemClass} item`}>
          <span className="oc-toolbar-secondary">{seedButton}</span>
          <span className="oc-toolbar-secondary">{saveQueueButton}</span>
          {loveButton}
        </li>
      ) : (
        <>
          {seedButton && (
            <li className={`${listItemClass} item oc-toolbar-secondary`}>
              {seedButton}
            </li>
          )}
          <li className={`${listItemClass} item oc-toolbar-secondary`}>
            {saveQueueButton}
          </li>
          <li className={`${listItemClass} item`}>{loveButton}</li>
        </>
      )}
    </>
  )
}

export default PlayerToolbar
