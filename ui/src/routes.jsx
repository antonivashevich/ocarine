import { ResourceContextProvider } from 'react-admin'
import PlaylistList from './playlist/PlaylistList'
import React from 'react'
import { Route } from 'react-router-dom'
import Personal from './personal/Personal'
import Explore from './layout/Explore'
import SearchPage from './layout/SearchPage'
import AdminPage from './admin/AdminPage'
import SecurityPage from './admin/SecurityPage'

const routes = [
  <Route
    exact
    key="playlists"
    path="/playlists/:scope(mine|shared)"
    render={(props) => (
      <ResourceContextProvider value="playlist">
        <PlaylistList
          {...props}
          resource="playlist"
          basePath="/playlist"
          syncWithLocation
          hasShow
          hasEdit
          hasCreate
          hasList
        />
      </ResourceContextProvider>
    )}
  />,
  <Route exact path="/personal" render={() => <Personal />} key={'personal'} />,
  <Route exact path="/explore" render={() => <Explore />} key={'explore'} />,
  <Route exact path="/search" render={() => <SearchPage />} key={'search'} />,
  <Route exact path="/admin" render={() => <AdminPage />} key={'admin'} />,
  <Route
    exact
    path="/security"
    render={() => <SecurityPage />}
    key={'security'}
  />,
]

export default routes
