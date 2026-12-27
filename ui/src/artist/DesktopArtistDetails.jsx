import { useArtistMetadata } from './useArtistMetadata'
import React, { useState } from 'react'
import { useTranslate } from 'react-admin'
import { Typography, Collapse } from '@material-ui/core'
import { makeStyles } from '@material-ui/core'
import Card from '@material-ui/core/Card'
import CardContent from '@material-ui/core/CardContent'
import ArtistExternalLinks from './ArtistExternalLink'
import config from '../config'
import { LoveButton, ImageUploadOverlay } from '../common'
import Lightbox from 'react-image-lightbox'
import ExpandInfoDialog from '../dialogs/ExpandInfoDialog'
import AlbumInfo from '../album/AlbumInfo'
import subsonic from '../subsonic'
import { SafeHTML } from '../common/SafeHTML'
import { Artwork } from '../common/Artwork'

const useStyles = makeStyles(
  (theme) => ({
    root: {
      display: 'flex',
      padding: '1em',
    },
    details: {
      display: 'flex',
      flex: '1',
      flexDirection: 'column',
    },
    biography: {
      display: 'inline-block',
      marginTop: '1em',
      float: 'left',
      wordBreak: 'break-word',
      cursor: 'pointer',
      minHeight: '4.5em',
    },
    content: {
      flex: '1 0 auto',
    },
    cover: {
      width: '12rem',
      height: '12rem',
      borderRadius: '6em',
      cursor: 'pointer',
      backgroundColor: 'transparent',
      transition: 'opacity 0.3s ease-in-out',
      objectFit: 'cover',
    },
    artistImage: {
      maxHeight: '12rem',
      minHeight: '12rem',
      width: '12rem',
      minWidth: '12rem',
      backgroundColor: 'inherit',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: 'none',
      position: 'relative',
    },
    artistDetail: {
      flex: '1',
      padding: '3%',
      display: 'flex',
      minHeight: '10rem',
    },
    button: {
      marginLeft: '0.9em',
    },
    loveButton: {
      top: theme.spacing(-0.2),
      left: theme.spacing(0.5),
    },
    rating: {
      marginTop: '5px',
    },
    metaLine: {
      color: 'var(--oc-muted)',
      fontSize: '0.875rem',
      marginTop: '6px',
    },
    artistName: {
      wordBreak: 'break-word',
      minWidth: 0,
    },
    titleRow: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(0.5),
      flexWrap: 'wrap',
    },
  }),
  { name: 'NDDesktopArtistDetails' },
)

const DesktopArtistDetails = ({
  artistInfo,
  record,
  biography,
  genres = [],
}) => {
  const [expanded, setExpanded] = useState(false)
  const translate = useTranslate()
  const classes = useStyles()
  const title = record.name
  const [isLightboxOpen, setLightboxOpen] = useState(false)
  const metaParts = useArtistMetadata(record, genres.slice(0, 4))

  return (
    <div className={classes.root}>
      <Card className={classes.artistDetail}>
        <Card className={classes.artistImage}>
          <Artwork
            record={record}
            className={classes.cover}
            title={title}
            onClick={() => setLightboxOpen(true)}
          />
          <ImageUploadOverlay
            entityType="artist"
            entityId={record.id}
            hasUploadedImage={!!record.uploadedImage}
          />
        </Card>
        <div className={classes.details}>
          <CardContent className={classes.content}>
            <div className={classes.titleRow}>
              <Typography
                component="h1"
                variant="h5"
                className={classes.artistName}
              >
                {title}
              </Typography>
              <LoveButton
                className={classes.loveButton}
                record={record}
                resource={'artist'}
                size={'default'}
              />
            </div>
            {metaParts.length > 0 && (
              <Typography variant="body2" className={classes.metaLine}>
                {metaParts.join(' · ')}
              </Typography>
            )}
            {biography && (
              <>
                <Collapse
                  collapsedHeight={'4.5em'}
                  in={expanded}
                  timeout={'auto'}
                  className={classes.biography}
                >
                  <Typography variant={'body1'}>
                    <span>
                      <SafeHTML>{biography}</SafeHTML>
                    </span>
                  </Typography>
                </Collapse>
                <button
                  type="button"
                  className="oc-expand-btn"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {translate(expanded ? 'ocarine.showLess' : 'ocarine.showMore')}
                </button>
              </>
            )}
          </CardContent>
          <Typography component={'div'} className={classes.button}>
            {config.enableExternalServices && (
              <ArtistExternalLinks artistInfo={artistInfo} record={record} />
            )}
          </Typography>
        </div>
        {isLightboxOpen && (
          <Lightbox
            imagePadding={50}
            animationDuration={200}
            imageTitle={record.name}
            mainSrc={subsonic.getCoverArtUrl(record)}
            onCloseRequest={() => setLightboxOpen(false)}
          />
        )}
      </Card>
      <ExpandInfoDialog content={<AlbumInfo />} />
    </div>
  )
}

export default DesktopArtistDetails
