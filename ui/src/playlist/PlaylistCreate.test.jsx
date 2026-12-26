import React from 'react'
import { render, screen } from '@testing-library/react'
import { TestContext } from 'ra-test'
import { describe, it, expect } from 'vitest'
import PlaylistCreate from './PlaylistCreate'

describe('<PlaylistCreate />', () => {
  it('defaults new playlists to private (public unchecked)', () => {
    render(
      <TestContext>
        <PlaylistCreate basePath="/playlist" resource="playlist" />
      </TestContext>,
    )
    const toggle = screen.getByRole('checkbox', {
      name: 'resources.playlist.fields.public',
    })
    expect(toggle.checked).toBe(false)
  })
})
