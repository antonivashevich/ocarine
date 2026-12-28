import React, { useState } from 'react'
import { ListItemIcon, MenuItem, Snackbar, Button } from '@material-ui/core'
import { MdGetApp, MdSystemUpdateAlt } from 'react-icons/md'
import { useTranslate, useNotify } from 'react-admin'
import { usePwa } from '../pwa'

export function PwaActions({ onClick }) {
  const { install, showInstall, applyUpdate } = usePwa()
  const t = useTranslate()
  const notify = useNotify()
  return (
    <>
      {showInstall && (
        <MenuItem
          onClick={() => {
            onClick?.()
            if (install)
              install().catch(() => notify('ocarine.installFailed', 'warning'))
            else notify('ocarine.installIOS', 'info', {}, false, 8000)
          }}
        >
          <ListItemIcon>
            <MdGetApp size={24} />
          </ListItemIcon>
          {t('ocarine.install')}
        </MenuItem>
      )}
      {applyUpdate && (
        <MenuItem onClick={() => applyUpdate()}>
          <ListItemIcon>
            <MdSystemUpdateAlt size={24} />
          </ListItemIcon>
          {t('ocarine.update')}
        </MenuItem>
      )}
    </>
  )
}

export function UpdateNotice() {
  const { applyUpdate } = usePwa()
  const [later, setLater] = useState(false)
  const t = useTranslate()
  if (!applyUpdate || later) return null
  return (
    <Snackbar
      open
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      message={t('ocarine.updateReady')}
      action={
        <>
          <Button color="inherit" onClick={() => setLater(true)}>
            {t('ocarine.later')}
          </Button>
          <Button color="inherit" onClick={() => applyUpdate()}>
            {t('ocarine.update')}
          </Button>
        </>
      }
    />
  )
}
