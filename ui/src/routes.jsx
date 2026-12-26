import React from 'react'
import { Route } from 'react-router-dom'
import Personal from './personal/Personal'
import Explore from './layout/Explore'
import SearchPage from './layout/SearchPage'

const routes = [
  <Route exact path="/personal" render={() => <Personal />} key={'personal'} />,
  <Route exact path="/explore" render={() => <Explore />} key={'explore'} />,
  <Route exact path="/search" render={() => <SearchPage />} key={'search'} />,
]

export default routes
