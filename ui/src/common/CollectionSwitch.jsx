import { useTranslate } from 'react-admin'
import { NavLink } from 'react-router-dom'

export const CollectionSwitch = () => {
  const translate = useTranslate()
  return (
    <nav
      className="oc-favourites"
      aria-label={translate('resources.collection.name')}
    >
      <NavLink exact to="/collection">
        {translate('ocarine.tracks')}
      </NavLink>
      <NavLink exact to="/album/collected">
        {translate('ocarine.albums')}
      </NavLink>
      <NavLink exact to="/artist/collected">
        {translate('ocarine.artists')}
      </NavLink>
    </nav>
  )
}
