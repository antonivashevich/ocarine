import { useTranslate } from 'react-admin'
import { NavLink } from 'react-router-dom'

export const HistorySwitch = () => {
  const translate = useTranslate()
  return (
    <nav className="oc-favourites" aria-label={translate('ocarine.history')}>
      <NavLink exact to="/song/history">
        {translate('ocarine.tracks')}
      </NavLink>
      <NavLink exact to="/album/recentlyPlayed">
        {translate('ocarine.albums')}
      </NavLink>
    </nav>
  )
}
