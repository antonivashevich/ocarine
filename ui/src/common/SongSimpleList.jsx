import React from 'react'
import PropTypes from 'prop-types'
import List from '@material-ui/core/List'
import ListItem from '@material-ui/core/ListItem'
import ButtonBase from '@material-ui/core/ButtonBase'
import ListItemText from '@material-ui/core/ListItemText'
import { makeStyles } from '@material-ui/core/styles'
import { sanitizeListRestProps } from 'react-admin'
import { DurationField, SongContextMenu } from './index'
import { setTrack } from '../actions'
import { useDispatch } from 'react-redux'
import { CollectionButton } from './CollectionButton'

const useStyles = makeStyles(
  {
    listItem: { padding: '8px', gap: 4 },
    play: {
      flex: 1,
      minWidth: 0,
      textAlign: 'left',
      justifyContent: 'flex-start',
      '&:focus-visible': { outline: '2px solid currentColor' },
    },
    text: { minWidth: 0, overflowWrap: 'anywhere' },
    title: {
      overflowWrap: 'anywhere',
    },
    secondary: {
      marginTop: '-3px',
      width: '96%',
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    artist: { minWidth: 0, paddingRight: 4 },
    timeStamp: {
      float: 'right',
      color: '#fff',
      fontWeight: '200',
      opacity: 0.6,
      fontSize: '12px',
      padding: '2px',
    },
  },
  { name: 'RaSongSimpleList' },
)

export const SongSimpleList = ({
  basePath,
  className,
  classes: classesOverride,
  data,
  hasBulkActions,
  ids,
  loading,
  onToggleItem,
  selectedIds,
  total,
  ...rest
}) => {
  const dispatch = useDispatch()
  const classes = useStyles({ classes: classesOverride })
  return (
    (loading || total > 0) && (
      <List className={className} {...sanitizeListRestProps(rest)}>
        {ids.map(
          (id) =>
            data[id] && (
              <ListItem key={id} className={classes.listItem}>
                <ButtonBase
                  className={classes.play}
                  onClick={() => dispatch(setTrack(data[id]))}
                >
                  <ListItemText
                    component="span"
                    secondaryTypographyProps={{ component: 'span' }}
                    className={classes.text}
                    primary={
                      <span className={classes.title}>{data[id].title}</span>
                    }
                    secondary={
                      <span className={classes.secondary}>
                        <span className={classes.artist}>
                          {data[id].artist}
                        </span>
                        <span className={classes.timeStamp}>
                          <DurationField
                            record={data[id]}
                            source={'duration'}
                          />
                        </span>
                      </span>
                    }
                  />
                </ButtonBase>
                <CollectionButton record={data[id]} />
                <SongContextMenu record={data[id]} visible />
              </ListItem>
            ),
        )}
      </List>
    )
  )
}

SongSimpleList.propTypes = {
  basePath: PropTypes.string,
  className: PropTypes.string,
  classes: PropTypes.object,
  data: PropTypes.object,
  hasBulkActions: PropTypes.bool.isRequired,
  ids: PropTypes.array,
  onToggleItem: PropTypes.func,
  selectedIds: PropTypes.arrayOf(PropTypes.any).isRequired,
}

SongSimpleList.defaultProps = {
  hasBulkActions: false,
  selectedIds: [],
}
