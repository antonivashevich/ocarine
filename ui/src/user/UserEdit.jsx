import { hasAdminRole, withRolePermissions } from './role'
import React, { useCallback } from 'react'
import { makeStyles } from '@material-ui/core/styles'
import {
  TextInput,
  BooleanInput,
  NumberInput,
  PasswordInput,
  SelectInput,
  Edit,
  required,
  email,
  SimpleForm,
  useTranslate,
  Toolbar,
  SaveButton,
  useMutation,
  useNotify,
  useRedirect,
  useRefresh,
  FormDataConsumer,
  usePermissions,
  useRecordContext,
} from 'react-admin'
import { Button, Typography } from '@material-ui/core'
import { ReadOnlyDateField, Title } from '../common'
import { adminFetch } from '../admin/api'
import DeleteUserButton from './DeleteUserButton'
import { LibrarySelectionField } from './LibrarySelectionField.jsx'
import { validateUserForm } from './userValidation'

const useStyles = makeStyles({
  toolbar: {
    display: 'flex',
    justifyContent: 'space-between',
  },
})

const UserTitle = ({ record }) => {
  const translate = useTranslate()
  const resourceName = translate('resources.user.name', { smart_count: 1 })
  return <Title subTitle={`${resourceName} ${record ? record.name : ''}`} />
}

const UserToolbar = ({ showDelete, ...props }) => (
  <Toolbar {...props} classes={useStyles()}>
    <SaveButton disabled={props.pristine} />
    {showDelete && <DeleteUserButton />}
  </Toolbar>
)

const CurrentPasswordInput = ({ formData, isMyself, ...rest }) => {
  const { permissions } = usePermissions()
  return formData.changePassword && (isMyself || permissions !== 'admin') ? (
    <PasswordInput className="ra-input" source="currentPassword" {...rest} />
  ) : null
}

const NewPasswordInput = ({ formData, ...rest }) => {
  const translate = useTranslate()
  return formData.changePassword ? (
    <PasswordInput
      source="password"
      className="ra-input"
      label={translate('resources.user.fields.newPassword')}
      {...rest}
    />
  ) : null
}

const ResetTwoFactorButton = () => {
  const record = useRecordContext()
  const translate = useTranslate()
  const notify = useNotify()
  const refresh = useRefresh()
  if (!record?.twoFactorEnabled) return null
  const handleReset = async () => {
    try {
      await adminFetch(
        `/api/admin/users/${encodeURIComponent(record.id)}/reset-2fa`,
        {
          method: 'POST',
        },
      )
      notify('ocarine.security.twoFactorReset', 'info')
      refresh()
    } catch {
      notify('ocarine.security.requestFailed', 'warning')
    }
  }
  return (
    <Button
      variant="outlined"
      color="secondary"
      onClick={handleReset}
      style={{ marginBottom: 16 }}
    >
      {translate('ocarine.security.resetTwoFactor')}
    </Button>
  )
}

const UserEdit = (props) => {
  const { permissions } = props
  const translate = useTranslate()
  const [mutate] = useMutation()
  const notify = useNotify()
  const redirect = useRedirect()
  const refresh = useRefresh()

  const isMyself = props.id === localStorage.getItem('userId')
  const getNameHelperText = () =>
    isMyself && {
      helperText: translate('resources.user.helperTexts.name'),
    }
  const canDelete = permissions === 'admin' && !isMyself

  const save = useCallback(
    async (values) => {
      try {
        await mutate(
          {
            type: 'update',
            resource: 'user',
            payload: { id: values.id, data: withRolePermissions(values) },
          },
          { returnPromise: true },
        )
        notify('resources.user.notifications.updated', 'info', {
          smart_count: 1,
        })
        permissions === 'admin' ? redirect('/user') : refresh()
      } catch (error) {
        if (error?.body?.errors) {
          return error.body.errors
        }
        notify('ra.page.error', 'warning')
      }
    },
    [mutate, notify, permissions, redirect, refresh],
  )

  // Custom validation function
  const validateForm = (values) => {
    return validateUserForm(values, translate)
  }

  return (
    <Edit title={<UserTitle />} undoable={false} {...props}>
      <SimpleForm
        variant={'outlined'}
        toolbar={<UserToolbar showDelete={canDelete} />}
        save={save}
        validate={validateForm}
      >
        {permissions === 'admin' && (
          <TextInput
            spellCheck={false}
            source="userName"
            validate={[required()]}
          />
        )}
        <TextInput
          source="name"
          validate={[required()]}
          {...getNameHelperText()}
        />
        <TextInput spellCheck={false} source="email" validate={[email()]} />
        <BooleanInput source="changePassword" />
        <FormDataConsumer>
          {(formDataProps) => (
            <CurrentPasswordInput
              spellCheck={false}
              isMyself={isMyself}
              {...formDataProps}
            />
          )}
        </FormDataConsumer>
        <FormDataConsumer>
          {(formDataProps) => (
            <NewPasswordInput spellCheck={false} {...formDataProps} />
          )}
        </FormDataConsumer>

        {permissions === 'admin' && (
          <SelectInput
            source="role"
            choices={[
              { id: 'user', name: translate('ocarine.roles.user') },
              {
                id: 'contributor',
                name: translate('ocarine.roles.contributor'),
              },
              { id: 'moderator', name: translate('ocarine.roles.moderator') },
              { id: 'admin', name: translate('ocarine.roles.admin') },
              { id: 'owner', name: translate('ocarine.roles.owner') },
            ]}
          />
        )}
        {permissions === 'admin' && (
          <NumberInput
            source="uploadQuotaBytes"
            helperText={translate(
              'resources.user.helperTexts.uploadQuotaBytes',
            )}
          />
        )}
        {permissions === 'admin' && <ResetTwoFactorButton />}

        {/* Conditional Library Selection for Admin Users Only */}
        {permissions === 'admin' && (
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
        )}

        <TextInput
          source="scrobbleFilter"
          multiline
          minRows={2}
          fullWidth
          spellCheck={false}
          style={{ maxWidth: '40em' }}
          inputProps={{ style: { resize: 'vertical' } }}
          helperText={translate('resources.user.helperTexts.scrobbleFilter')}
        />

        <ReadOnlyDateField source="lastLoginAt" />
        <ReadOnlyDateField source="lastAccessAt" />
        <ReadOnlyDateField source="updatedAt" />
        <ReadOnlyDateField source="createdAt" />
      </SimpleForm>
    </Edit>
  )
}

export default UserEdit
