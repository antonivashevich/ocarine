import { hasAdminRole, withRolePermissions } from './role'
import React, { useCallback } from 'react'
import {
  Create,
  email,
  FormDataConsumer,
  NumberInput,
  PasswordInput,
  required,
  SelectInput,
  SimpleForm,
  TextInput,
  useMutation,
  useNotify,
  useRedirect,
  useTranslate,
} from 'react-admin'
import { Typography } from '@material-ui/core'
import { Title } from '../common'
import { LibrarySelectionField } from './LibrarySelectionField.jsx'

const UserCreate = (props) => {
  const translate = useTranslate()
  const [mutate] = useMutation()
  const notify = useNotify()
  const redirect = useRedirect()
  const resourceName = translate('resources.user.name', { smart_count: 1 })
  const title = translate('ra.page.create', {
    name: `${resourceName}`,
  })

  const save = useCallback(
    async (values) => {
      try {
        await mutate(
          {
            type: 'create',
            resource: 'user',
            payload: { data: withRolePermissions(values) },
          },
          { returnPromise: true },
        )
        notify('resources.user.notifications.created', 'info', {
          smart_count: 1,
        })
        redirect('/user')
      } catch (error) {
        if (error.body.errors) {
          return error.body.errors
        }
      }
    },
    [mutate, notify, redirect],
  )

  // Custom validation function
  const validateUserForm = (values) => {
    const errors = {}
    // Library selection is optional for non-admin users since they will be auto-assigned to default libraries
    // No validation required for library selection
    return errors
  }

  return (
    <Create title={<Title subTitle={title} />} {...props}>
      <SimpleForm save={save} validate={validateUserForm} variant={'outlined'}>
        <TextInput
          spellCheck={false}
          source="userName"
          validate={[required()]}
        />
        <TextInput source="name" validate={[required()]} />
        <TextInput spellCheck={false} source="email" validate={[email()]} />
        <PasswordInput
          spellCheck={false}
          source="password"
          validate={[required()]}
        />
        <SelectInput
          source="role"
          defaultValue="user"
          choices={[
            { id: 'user', name: translate('ocarine.roles.user') },
            { id: 'contributor', name: translate('ocarine.roles.contributor') },
            { id: 'moderator', name: translate('ocarine.roles.moderator') },
            { id: 'admin', name: translate('ocarine.roles.admin') },
            { id: 'owner', name: translate('ocarine.roles.owner') },
          ]}
        />
        <NumberInput
          source="uploadQuotaBytes"
          helperText={translate('resources.user.helperTexts.uploadQuotaBytes')}
        />

        {/* Conditional Library Selection */}
        <FormDataConsumer>
          {({ formData }) => (
            <>
              {!hasAdminRole(formData) && <LibrarySelectionField />}

              {hasAdminRole(formData) && (
                <Typography
                  variant="body2"
                  color="textSecondary"
                  style={{ marginTop: 16, marginBottom: 16 }}
                >
                  {translate('resources.user.message.adminAutoLibraries')}
                </Typography>
              )}
            </>
          )}
        </FormDataConsumer>
      </SimpleForm>
    </Create>
  )
}

export default UserCreate
