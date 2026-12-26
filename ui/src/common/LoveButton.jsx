import React from 'react'
import PropTypes from 'prop-types'
import { TbHeartBroken, TbHeartBrokenFilled } from 'react-icons/tb'
import FavoriteIcon from '@material-ui/icons/Favorite'
import FavoriteBorderIcon from '@material-ui/icons/FavoriteBorder'
import IconButton from '@material-ui/core/IconButton'
import { makeStyles } from '@material-ui/core/styles'
import clsx from 'clsx'
import { preferenceOf, useToggleLove } from './useToggleLove'
import { useDateLocale } from '../i18n/useDateLocale'
import { formatDateTime } from '../utils/formatters'
import { useRecordContext, useTranslate } from 'react-admin'
import config from '../config'
import { isDateSet } from '../utils/validations'

const useStyles = makeStyles(
  {
    love: {
      color: (props) => props.color,
      visibility: (props) =>
        props.visible === false
          ? 'hidden'
          : props.loved
            ? 'visible'
            : 'inherit',
    },
  },
  { name: 'NDLoveButton' },
)

export const LoveButton = ({
  resource,
  color,
  visible,
  size,
  component: Button,
  addLabel,
  heartOnly = false,
  disabled,
  className,
  record: recordProp,
  ...rest
}) => {
  const record = useRecordContext({ record: recordProp }) || {}
  const translate = useTranslate()
  const preference = preferenceOf(record)
  const classes = useStyles({ color, visible, loved: preference !== 'neutral' })
  const [toggleLove, loading] = useToggleLove(resource, record)
  const locale = useDateLocale()

  if (!config.enableFavourites) return null

  const control = (choice, Icon, ActiveIcon) => {
    const active = preference === choice
    const broken = heartOnly && preference === 'dislike'
    const Glyph = broken ? TbHeartBrokenFilled : active ? ActiveIcon : Icon
    const label = translate('ocarine.' + choice)
    const title =
      active && resource === 'playlist' && isDateSet(record.starredAt)
        ? formatDateTime(record.starredAt, locale)
        : active
          ? translate('ocarine.resetPreference')
          : label
    return (
      <Button
        {...rest}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          toggleLove(choice)
        }}
        size="small"
        disabled={disabled || loading || record.missing}
        className={clsx(classes.love, className)}
        aria-label={label}
        aria-pressed={active}
        title={title}
        data-preference={choice}
        data-broken={broken || undefined}
      >
        {broken || choice === 'dislike' ? (
          <Glyph
            aria-hidden="true"
            size={size === 'default' ? 24 : size === 'inherit' ? '1em' : 20}
          />
        ) : (
          <Glyph fontSize={size} />
        )}
      </Button>
    )
  }
  return (
    <>
      {control('like', FavoriteBorderIcon, FavoriteIcon)}
      {!heartOnly &&
        resource !== 'playlist' &&
        control('dislike', TbHeartBroken, TbHeartBrokenFilled)}
    </>
  )
}

LoveButton.propTypes = {
  resource: PropTypes.string.isRequired,
  record: PropTypes.object,
  visible: PropTypes.bool,
  heartOnly: PropTypes.bool,
  color: PropTypes.string,
  size: PropTypes.string,
  component: PropTypes.object,
  disabled: PropTypes.bool,
}

LoveButton.defaultProps = {
  addLabel: true,
  visible: true,
  size: 'small',
  color: 'inherit',
  component: IconButton,
  disabled: false,
}
