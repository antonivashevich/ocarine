import { baseUrl } from '../utils'

export async function adminFetch(path, options = {}) {
  const token = localStorage.getItem('token')
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { 'X-ND-Authorization': `Bearer ${token}` } : {}),
    ...options.headers,
  }
  const response = await fetch(baseUrl(path), { ...options, headers })
  const refreshed = response.headers.get('X-ND-Authorization')
  if (refreshed && response.ok && localStorage.getItem('token') === token) {
    localStorage.setItem('token', refreshed)
  }
  if (response.status === 204) {
    return null
  }
  if (!response.ok) {
    const err = new Error(
      response.status === 401
        ? 'ocarine.security.verificationFailed'
        : 'ocarine.security.requestFailed',
    )
    err.status = response.status
    throw err
  }
  return response.json()
}
