import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { render, screen, fireEvent } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import MobileNavigation from './MobileNavigation'

vi.mock('react-admin', () => ({ useTranslate: () => (key) => key }))

it('selects the current tab and routes to personal playlists', () => {
  render(
    <MemoryRouter initialEntries={['/collection']}>
      <MobileNavigation />
    </MemoryRouter>,
  )
  const selected = () => screen.getByRole('link', { current: 'page' })
  expect(selected()).toHaveAttribute('href', '/collection')
  fireEvent.click(screen.getByText('ocarine.playlists'))
  expect(selected()).toHaveAttribute('href', '/playlists/mine')
  fireEvent.click(screen.getByText('ocarine.home'))
  expect(selected()).toHaveAttribute('href', '/')
})
