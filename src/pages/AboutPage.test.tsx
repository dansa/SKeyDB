import {render, screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router'
import {describe, expect, it} from 'vitest'

import {AboutPage} from './AboutPage'

describe('AboutPage', () => {
  it('lists each project and community destination once and acknowledges past contributors', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', {level: 1, name: 'About SKeyDB'})).toBeInTheDocument()
    expect(screen.getByRole('link', {name: 'Email SKeyDB'})).toHaveAttribute(
      'href',
      'mailto:skeydb@dansa.dev?subject=SKeyDB%20feedback',
    )
    expect(screen.getByRole('link', {name: 'Contact Fjant'})).toHaveAttribute(
      'href',
      'https://discord.com/users/1280181546527096993',
    )
    expect(screen.getByRole('link', {name: 'GitHub'})).toHaveAttribute(
      'href',
      'https://github.com/dansa/SKeyDB',
    )
    expect(screen.getAllByRole('link', {name: /Mythag Library/})).toHaveLength(1)
    expect(screen.getByRole('link', {name: 'Mythag Library'})).toHaveAttribute(
      'href',
      'https://discord.gg/NHWAtU4RUh',
    )
    expect(screen.getByRole('link', {name: 'SKeyDB on X'})).toHaveAttribute(
      'href',
      'https://x.com/skeydb',
    )
    expect(screen.getByRole('link', {name: 'Morimens HuijiWiki'})).toHaveAttribute(
      'href',
      'https://morimens.huijiwiki.com/p/1',
    )
    expect(
      screen.getByRole('link', {name: 'Transfer saved data from GitHub Pages'}),
    ).toHaveAttribute('href', '/migrate')
    expect(screen.getByRole('heading', {name: 'Acknowledgements'})).toBeInTheDocument()
    expect(screen.getByText(/DZ-David.*Jynn, Fish, and Frosthief/)).toBeInTheDocument()
    expect(screen.getByRole('heading', {name: 'Legal'})).toBeInTheDocument()
  })
})
