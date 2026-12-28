import React, { useCallback, useEffect, useState } from 'react'
import './ocarine.css'
import { useDispatch } from 'react-redux'
import { useMediaQuery } from '@material-ui/core'
import {
  Layout as RALayout,
  toggleSidebar,
  setSidebarVisibility,
} from 'react-admin'
import { makeStyles } from '@material-ui/core/styles'
import { HotKeys } from 'react-hotkeys'
import SecurityPage from '../admin/SecurityPage'
import MobileNavigation from './MobileNavigation'
import { UpdateNotice } from './PwaActions'
import Menu from './Menu'
import AppBar from './AppBar'
import Notification from './Notification'
import useCurrentTheme from '../themes/useCurrentTheme'
import { useSearchRefocus } from '../common'

const useStyles = makeStyles({
  root: { paddingBottom: 96 },
})

const Layout = (props) => {
  const [enrolling, setEnrolling] = useState(
    () => localStorage.getItem('twoFactorSetupRequired') === 'true',
  )
  const theme = useCurrentTheme()
  const classes = useStyles()
  const dispatch = useDispatch()
  const mobile = useMediaQuery('(max-width:599px)')
  useEffect(() => {
    if (mobile) dispatch(setSidebarVisibility(false))
  }, [mobile, dispatch])
  useSearchRefocus()

  const keyHandlers = {
    TOGGLE_MENU: useCallback(() => dispatch(toggleSidebar()), [dispatch]),
  }

  if (enrolling) {
    return <SecurityPage enrollment onContinue={() => setEnrolling(false)} />
  }

  return (
    <HotKeys handlers={keyHandlers}>
      <RALayout
        {...props}
        className={classes.root + ' oc-shell'}
        menu={Menu}
        appBar={AppBar}
        theme={theme}
        notification={Notification}
      />
      {mobile && <MobileNavigation />}
      <UpdateNotice />
    </HotKeys>
  )
}

export default Layout
