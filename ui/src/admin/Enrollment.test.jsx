import React from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import SecurityPage from './SecurityPage'

vi.mock('../common', () => import('../common/Title'))
vi.mock('react-admin', () => ({
  useTranslate: () => (key) => key,
  useNotify: () => vi.fn(),
  useLogout: () => vi.fn(),
}))
vi.mock('./api', () => ({
  adminFetch: async (path) =>
    path.endsWith('/sessions') ? [] : { setupRequired: true, enabled: false },
}))

it('renders mandatory enrollment before the admin layout provides a theme', async () => {
  render(<SecurityPage enrollment />)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(
    screen.getByRole('heading', { name: 'ocarine.security.title' }),
  ).toBeInTheDocument()
})
