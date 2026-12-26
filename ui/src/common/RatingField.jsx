import React from 'react'
import { useRecordContext } from 'react-admin'
import { LoveButton } from './LoveButton'

export const RatingField = (props) => {
  const record = useRecordContext(props)
  if (!record || props.visible === false) return null
  return (
    <LoveButton
      heartOnly
      resource={props.resource}
      record={record}
      size={props.size === 'medium' ? 'default' : 'small'}
    />
  )
}
