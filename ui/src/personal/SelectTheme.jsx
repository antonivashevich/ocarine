import { SelectInput, useTranslate } from 'react-admin'
import { useDispatch, useSelector } from 'react-redux'
import { changeTheme } from '../actions'

const themeChoices = [{ id: 'DarkTheme', name: 'Ocarine Dark' }]

export const SelectTheme = (props) => {
  const translate = useTranslate()
  const dispatch = useDispatch()
  const currentTheme = useSelector((state) => state.theme)
  return (
    <SelectInput
      {...props}
      source="theme"
      label={translate('menu.personal.options.theme')}
      defaultValue={
        themeChoices.some((choice) => choice.id === currentTheme)
          ? currentTheme
          : 'DarkTheme'
      }
      translateChoice={false}
      choices={themeChoices}
      onChange={(event) => {
        dispatch(changeTheme(event.target.value))
      }}
    />
  )
}
