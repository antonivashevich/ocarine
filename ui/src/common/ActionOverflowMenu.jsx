import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { IconButton, ListItemIcon, Menu, MenuItem } from '@material-ui/core'
import MoreVertIcon from '@material-ui/icons/MoreVert'
import { useTranslate } from 'react-admin'

export const ActionOverflowMenu = ({ items, disabled = false }) => {
  const translate = useTranslate()
  const [anchorEl, setAnchorEl] = useState(null)
  const visible = items.filter(Boolean)
  if (!visible.length) return null
  const label = translate('ocarine.moreActions')
  const open = Boolean(anchorEl)

  return (
    <>
      <IconButton
        size="small"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={(event) => setAnchorEl(event.currentTarget)}
      >
        <MoreVertIcon fontSize="small" />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        keepMounted={false}
      >
        {visible.map((item) => (
          <MenuItem
            key={item.key}
            disabled={item.disabled}
            onClick={() => {
              setAnchorEl(null)
              item.onClick()
            }}
          >
            {item.icon && (
              <ListItemIcon style={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
            )}
            {item.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

ActionOverflowMenu.propTypes = {
  items: PropTypes.arrayOf(PropTypes.object).isRequired,
  disabled: PropTypes.bool,
}
