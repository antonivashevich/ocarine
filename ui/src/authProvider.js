import { jwtDecode } from 'jwt-decode'
import { baseUrl } from './utils'
import { adminFetch } from './admin/api'
import config from './config'

// config sent from server may contain authentication info, for example when the user is authenticated
// by a reverse proxy request header
if (config.auth || config.socialAuth) {
  try {
    if (config.socialAuth) {
      localStorage.removeItem('avatar')
    }
    storeAuthenticationInfo(config.auth || config.socialAuth)
  } catch (e) {
    // eslint-disable-next-line no-console
    console.log(e)
  }
}

function storeAuthenticationInfo(authInfo) {
  authInfo.token && localStorage.setItem('token', authInfo.token)
  localStorage.setItem('userId', authInfo.id)
  localStorage.setItem('name', authInfo.name)
  localStorage.setItem('username', authInfo.username)
  authInfo.avatar && localStorage.setItem('avatar', authInfo.avatar)
  localStorage.setItem('role', authInfo.isAdmin ? 'admin' : 'regular')
  localStorage.setItem(
    'ocarine-role',
    authInfo.role || (authInfo.isAdmin ? 'admin' : 'user'),
  )
  if (authInfo.sessionId) localStorage.setItem('sessionId', authInfo.sessionId)
  else localStorage.removeItem('sessionId')
  localStorage.setItem(
    'twoFactorSetupRequired',
    authInfo.twoFactorSetupRequired ? 'true' : 'false',
  )
  if (authInfo.subsonicToken) {
    localStorage.setItem('subsonic-salt', authInfo.subsonicSalt)
    localStorage.setItem('subsonic-token', authInfo.subsonicToken)
  } else {
    localStorage.removeItem('subsonic-salt')
    localStorage.removeItem('subsonic-token')
  }
  localStorage.setItem('is-authenticated', 'true')
}

const authProvider = {
  login: ({ username, password, challenge, code }) => {
    let url = baseUrl('/auth/login')
    let body = { username, password }
    if (challenge) {
      url = baseUrl('/auth/2fa/verify')
      body = { challenge, code }
    } else if (config.firstTime) {
      url = baseUrl('/auth/createAdmin')
    }
    const request = new Request(url, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: new Headers({ 'Content-Type': 'application/json' }),
    })
    return fetch(request)
      .then((response) => {
        if (response.status < 200 || response.status >= 300) {
          throw new Error(response.statusText)
        }
        return response.json()
      })
      .then((response) => {
        if (response.twoFactorRequired && response.challenge) {
          const err = new Error('ra.auth.two_factor_required')
          err.twoFactorRequired = true
          err.challenge = response.challenge
          err.username = response.username || username
          throw err
        }
        jwtDecode(response.token) // Validate token
        storeAuthenticationInfo(response)
        // Avoid "going to create admin" dialog after logout/login without a refresh
        config.firstTime = false
        return response
      })
      .catch((error) => {
        if (error?.twoFactorRequired) {
          throw error
        }
        if (
          error.message === 'Failed to fetch' ||
          error.stack === 'TypeError: Failed to fetch'
        ) {
          throw new Error('errors.network_error')
        }

        throw new Error(error)
      })
  },

  logout: async () => {
    const id = localStorage.getItem('sessionId')
    if (id && localStorage.getItem('token')) {
      try {
        await adminFetch('/api/security/sessions/' + encodeURIComponent(id), {
          method: 'DELETE',
          keepalive: true,
          signal: AbortSignal.timeout(5000),
        })
      } catch {
        // Local sign-out must still work when the server is unreachable.
      }
    }
    removeItems()
    // Only proxy-authenticated sessions go to the IdP; others (e.g. direct LAN access) get the login form
    if (
      config.extAuthLogoutURL &&
      (config.auth || config.socialTwoFactor?.provider === 'proxy')
    ) {
      window.location.href = config.extAuthLogoutURL
      return Promise.resolve(false)
    }
    return Promise.resolve()
  },

  checkAuth: () =>
    localStorage.getItem('is-authenticated')
      ? Promise.resolve()
      : Promise.reject(),

  checkError: ({ status }) => {
    if (status === 401) {
      removeItems()
      return Promise.reject()
    }
    return Promise.resolve()
  },

  getPermissions: () => {
    const role = localStorage.getItem('role')
    return role ? Promise.resolve(role) : Promise.reject()
  },

  getIdentity: () => {
    return Promise.resolve({
      id: localStorage.getItem('username'),
      fullName: localStorage.getItem('name'),
      avatar: localStorage.getItem('avatar'),
    })
  },
}

const removeItems = () => {
  localStorage.removeItem('token')
  localStorage.removeItem('userId')
  localStorage.removeItem('name')
  localStorage.removeItem('username')
  localStorage.removeItem('avatar')
  localStorage.removeItem('role')
  localStorage.removeItem('ocarine-role')
  localStorage.removeItem('sessionId')
  localStorage.removeItem('twoFactorSetupRequired')
  localStorage.removeItem('subsonic-salt')
  localStorage.removeItem('subsonic-token')
  localStorage.removeItem('is-authenticated')
}

export default authProvider
