import React, { useState } from 'react'
import { useSelector } from 'react-redux'
import { Divider, makeStyles } from '@material-ui/core'
import clsx from 'clsx'
import { useTranslate, MenuItemLink, getResources } from 'react-admin'
import {
  RiHome5Line,
  RiArrowDownSLine,
  RiBookmarkLine,
  RiCompass3Line,
  RiHistoryLine,
} from 'react-icons/ri'
import FavoriteBorderIcon from '@material-ui/icons/FavoriteBorder'
import ViewListIcon from '@material-ui/icons/ViewList'
import AlbumIcon from '@material-ui/icons/Album'
import SubMenu from './SubMenu'
import { humanize, pluralize } from 'inflection'
import albumLists from '../album/albumLists'
import PlaylistsSubMenu from './PlaylistsSubMenu'
import LibrarySelector from '../common/LibrarySelector'
import config from '../config'

const useStyles = makeStyles((theme) => ({
  root: {
    marginTop: theme.spacing(1),
    marginBottom: theme.spacing(1),
    transition: theme.transitions.create('width', {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.leavingScreen,
    }),
    paddingBottom: (props) => (props.addPadding ? '80px' : '20px'),
  },
  open: {
    width: 240,
  },
  closed: {
    width: 55,
  },
  active: {
    color: theme.palette.text.primary,
    fontWeight: 'bold',
  },
}))

const translatedResourceName = (resource, translate) =>
  translate(`resources.${resource.name}.name`, {
    smart_count: 2,
    _:
      resource.options && resource.options.label
        ? translate(resource.options.label, {
            smart_count: 2,
            _: resource.options.label,
          })
        : humanize(pluralize(resource.name)),
  })

function NavigationGroup({ open, label, children }) {
  const [expanded, setExpanded] = useState(true)
  return (
    <>
      {open && (
        <button
          className="oc-nav-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {label}
          <RiArrowDownSLine size={17} />
        </button>
      )}
      {(!open || expanded) && children}
    </>
  )
}

const Menu = ({ dense = false }) => {
  const open = useSelector((state) => state.admin.ui.sidebarOpen)
  const translate = useTranslate()
  const queue = useSelector((state) => state.player?.queue)
  const classes = useStyles({ addPadding: queue.length > 0 })
  const resources = useSelector(getResources)

  // TODO State is not persisted in mobile when you close the sidebar menu. Move to redux?
  const [state, setState] = useState({
    menuAlbumList: false,
    menuPlaylists: true,
    menuSharedPlaylists: true,
  })

  const handleToggle = (menu) => {
    setState((state) => ({ ...state, [menu]: !state[menu] }))
  }

  const renderResourceMenuItemLink = (resource) => (
    <MenuItemLink
      role="link"
      key={resource.name}
      to={
        resource.name === 'playlist' ? '/playlists/mine' : `/${resource.name}`
      }
      exact={resource.name === 'song'}
      isActive={(match, { pathname }) => {
        if (resource.name === 'collection') {
          return (
            pathname === '/collection' ||
            pathname === '/album/collected' ||
            pathname === '/artist/collected'
          )
        }
        return (
          Boolean(match) &&
          pathname !== '/artist/starred' &&
          pathname !== '/artist/collected'
        )
      }}
      activeClassName={classes.active + ' oc-active'}
      primaryText={
        resource.name === 'playlist'
          ? translate('ocarine.myPlaylists')
          : translatedResourceName(resource, translate)
      }
      leftIcon={resource.icon || <ViewListIcon />}
      sidebarIsOpen={open}
      dense={dense}
    />
  )

  const renderAlbumMenuItemLink = (type, al) => {
    const resource = resources.find((r) => r.name === 'album')
    if (!resource) {
      return null
    }

    const albumListAddress = `/album/${type}`

    const name = translate(`resources.album.lists.${type || 'default'}`, {
      _: translatedResourceName(resource, translate),
    })

    return (
      <MenuItemLink
        role="link"
        key={albumListAddress}
        to={albumListAddress}
        activeClassName={classes.active + ' oc-active'}
        primaryText={name}
        leftIcon={al.icon || <ViewListIcon />}
        sidebarIsOpen={open}
        dense={dense}
        exact
      />
    )
  }

  const subItems = (subMenu) => (resource) =>
    resource.hasList && resource.options && resource.options.subMenu === subMenu

  return (
    <div
      className={clsx('oc-nav', classes.root, {
        [classes.open]: open,
        [classes.closed]: !open,
      })}
    >
      <MenuItemLink
        role="link"
        to="/"
        exact
        primaryText={translate('ocarine.home')}
        leftIcon={<RiHome5Line size={23} />}
        sidebarIsOpen={open}
        activeClassName="oc-active"
      />
      <NavigationGroup open={open} label={translate('ocarine.personal')}>
        {resources
          .filter((r) => r.name === 'collection')
          .map(renderResourceMenuItemLink)}
        {config.enableFavourites && (
          <MenuItemLink
            role="link"
            to="/song/starred"
            isActive={(_, { pathname }) =>
              pathname === '/song/starred' ||
              pathname === '/album/starred' ||
              pathname === '/artist/starred'
            }
            activeClassName={classes.active + ' oc-active'}
            primaryText={translate('ocarine.favourites')}
            leftIcon={<FavoriteBorderIcon fontSize={'small'} />}
            sidebarIsOpen={open}
            dense={dense}
          />
        )}
        <MenuItemLink
          role="link"
          to="/song/history"
          isActive={(_, { pathname }) =>
            pathname === '/song/history' || pathname === '/album/recentlyPlayed'
          }
          activeClassName={classes.active + ' oc-active'}
          primaryText={translate('ocarine.history')}
          leftIcon={<RiHistoryLine size={20} />}
          sidebarIsOpen={open}
          dense={dense}
        />
        <MenuItemLink
          role="link"
          to="/album/followed"
          primaryText={translate('ocarine.followedReleases')}
          leftIcon={<RiBookmarkLine size={20} />}
          sidebarIsOpen={open}
          dense={dense}
        />
        {resources.filter(subItems('playlist')).map(renderResourceMenuItemLink)}
      </NavigationGroup>
      <Divider />
      <NavigationGroup open={open} label={translate('ocarine.catalog')}>
        {open && <LibrarySelector />}
        <MenuItemLink
          role="link"
          to="/explore"
          exact
          activeClassName={classes.active + ' oc-active'}
          primaryText={translate('ocarine.library')}
          leftIcon={<RiCompass3Line size={20} />}
          sidebarIsOpen={open}
          dense={dense}
        />
        <SubMenu
          handleToggle={() => handleToggle('menuAlbumList')}
          isOpen={state.menuAlbumList}
          sidebarIsOpen={open}
          name="menu.albumList"
          icon={<AlbumIcon />}
          dense={dense}
        >
          {Object.keys(albumLists)
            .filter((k) => !['starred', 'recentlyPlayed'].includes(k))
            .map((type) => renderAlbumMenuItemLink(type, albumLists[type]))}
        </SubMenu>
        {resources
          .filter((r) => r.name !== 'collection')
          .filter(subItems(undefined))
          .map(renderResourceMenuItemLink)}
      </NavigationGroup>
      {config.devSidebarPlaylists && open && (
        <>
          <Divider />
          <PlaylistsSubMenu
            state={state}
            setState={setState}
            sidebarIsOpen={open}
            dense={dense}
          />
        </>
      )}
    </div>
  )
}

export default Menu
