import { useTranslate } from 'react-admin'
import { NavLink } from 'react-router-dom'

export const FavouritesSwitch = () => {
  const translate = useTranslate()
  return (
    <nav className="oc-favourites" aria-label={translate('ocarine.favourites')}>
      <NavLink to="/song/starred">{translate('ocarine.tracks')}</NavLink>
      <NavLink to="/album/starred">{translate('ocarine.albums')}</NavLink>
      <NavLink to="/artist/starred">{translate('ocarine.artists')}</NavLink>
    </nav>
  )
}
