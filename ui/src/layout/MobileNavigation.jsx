import React from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslate } from 'react-admin'
import {
  RiHome5Line,
  RiCompass3Line,
  RiStackLine,
  RiPlayList2Line,
} from 'react-icons/ri'

const tabs = [
  ['/', 'home', RiHome5Line],
  ['/explore', 'library', RiCompass3Line],
  ['/collection', 'personal', RiStackLine],
  ['/playlists/mine', 'playlists', RiPlayList2Line],
]

export default function MobileNavigation() {
  const t = useTranslate()
  return (
    <nav className="oc-tabs" aria-label={t('ocarine.navigation')}>
      {tabs.map(([to, label, Icon]) => (
        <NavLink
          key={to}
          to={to}
          exact={to === '/'}
          isActive={
            to === '/playlists/mine'
              ? (_, location) => /^\/playlists?\//.test(location.pathname)
              : undefined
          }
        >
          <Icon aria-hidden="true" size={22} />
          <span>{t('ocarine.' + label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}
