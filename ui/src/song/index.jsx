import React from 'react'
import SongList from './SongList'
import LibraryMusicIcon from '@material-ui/icons/LibraryMusic'
import { Title } from '../common/Title'
import { CollectionSwitch } from '../common/CollectionSwitch'
import { useTranslate } from 'react-admin'
import { Box, Typography } from '@material-ui/core'
import MusicNoteOutlinedIcon from '@material-ui/icons/MusicNoteOutlined'
import MusicNoteIcon from '@material-ui/icons/MusicNote'
import DynamicMenuIcon from '../layout/DynamicMenuIcon'

export default {
  list: SongList,
  icon: (
    <DynamicMenuIcon
      path={'song'}
      icon={MusicNoteOutlinedIcon}
      activeIcon={MusicNoteIcon}
    />
  ),
}

const CollectionEmpty = () => {
  const translate = useTranslate()
  return (
    <Box textAlign="center" p={4}>
      <LibraryMusicIcon color="action" fontSize="large" />
      <Typography variant="h6" component="h2">
        {translate('resources.collection.name')}
      </Typography>
      <Typography color="textSecondary">
        {translate('resources.collection.empty')}
      </Typography>
    </Box>
  )
}

export const CollectionList = (props) => (
  <>
    <CollectionSwitch />
    <SongList
      {...props}
      resource="song"
      filter={{ collected: true, missing: false }}
      title={<Title subTitle="resources.collection.name" />}
      empty={<CollectionEmpty />}
    />
  </>
)
