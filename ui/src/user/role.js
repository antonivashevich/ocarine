export const hasAdminRole = ({ role, isAdmin }) =>
  role ? role === 'admin' || role === 'owner' : Boolean(isAdmin)

export const withRolePermissions = (values) =>
  values.role ? { ...values, isAdmin: hasAdminRole(values) } : values
