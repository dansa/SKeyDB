import {Suspense, useState} from 'react'

import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import * as recordRepository from '@/data-access/public-data/recordRepository'
import * as referenceLayer from '@/domain/global-database-reference-layer'
import {getRelicById, loadRelicRecordById} from '@/domain/relics'

import {createDatabaseDetailCatalogLookup, dbDetailRegistry} from '../detail/dbDetailRegistry'
import {buildRelicVariantLabels, getRelicVariantMetadataLabels} from './relic-database-presentation'
import {RelicDetailModal} from './RelicDetailModal'

async function loadFixture(id: string) {
  const item = getRelicById(id)
  const fullData = await loadRelicRecordById(id)
  if (!item || !fullData) throw new Error(`Missing relic fixture ${id}`)
  return {fullData, item}
}

function setModalViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {configurable: true, value: width})
  fireEvent(window, new Event('resize'))
}

describe('RelicDetailModal', () => {
  beforeEach(() => {
    setModalViewport(1024)
  })

  it('shows a loading state for a cold Related Skills request and retries a failed request', async () => {
    await import('./DatabaseRichTextContent')
    const {fullData, item} = await loadFixture('relic-0177')
    const hydrate = referenceLayer.hydrateGlobalDatabaseReferenceInfo
    let rejectLoad: ((reason: Error) => void) | undefined
    const delayed = new Promise<Awaited<ReturnType<typeof hydrate>>>((_, reject) => {
      rejectLoad = reject
    })
    let first = true
    const spy = vi
      .spyOn(referenceLayer, 'hydrateGlobalDatabaseReferenceInfo')
      .mockImplementation((info, ...args) => {
        if (first && info.id === 'derived.global.archor-off') {
          first = false
          return delayed
        }
        return hydrate(info, ...args)
      })
    try {
      const user = userEvent.setup()
      render(
        <MemoryRouter>
          <RelicDetailModal fullData={fullData} item={item} onClose={vi.fn()} />
        </MemoryRouter>,
      )
      await user.click(await screen.findByRole('button', {name: "Navigator's Choice"}))
      const trail = await screen.findByRole('dialog', {name: 'Database reference details'})
      const related = (await within(trail).findAllByRole('button', {name: 'Archor Off'}))[1]
      await user.click(related)
      expect(related).toHaveAttribute('aria-busy', 'true')
      expect(related).toHaveTextContent('Loading details')
      await act(async () => {
        rejectLoad?.(new Error('temporary load failure'))
      })
      expect(related).toHaveTextContent('Select again to retry.')
      await user.click(related)
      await waitFor(() => {
        expect(trail).toHaveTextContent('Final DMG +10%')
      })
    } finally {
      spy.mockRestore()
    }
  })

  it.each([
    ['Archor Off', 'Final DMG +10%', 'related'],
    ['Harbored Rest', 'gain 1 Arithmetica', 'related'],
    ['Archor Off', 'Final DMG +10%', 'inline'],
    ['Harbored Rest', 'gain 1 Arithmetica', 'inline'],
  ])('hydrates %s (%s) from the %s link on Guidance of Erasmus', async (name, effect, path) => {
    const {fullData, item} = await loadFixture('relic-0177')
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RelicDetailModal fullData={fullData} item={item} onClose={vi.fn()} />
      </MemoryRouter>,
    )
    if (path === 'inline') {
      await user.click(await screen.findByRole('button', {name}))
    } else {
      await user.click(await screen.findByRole('button', {name: "Navigator's Choice"}))
      const trail = await screen.findByRole('dialog', {name: 'Database reference details'})
      const options = await within(trail).findAllByRole('button', {name})
      expect(options).toHaveLength(2)
      await user.click(options[1])
    }

    const trail = await screen.findByRole('dialog', {name: 'Database reference details'})
    await waitFor(() => {
      expect(trail).toHaveTextContent(effect)
      expect(trail).toHaveTextContent('Cost 0')
    })
  })

  it('de-duplicates equivalent variant type and category metadata', () => {
    expect(getRelicVariantMetadataLabels({category: 'PENDULUM', variantType: 'PENDULUM'})).toEqual([
      'Pendulum',
    ])
    expect(getRelicVariantMetadataLabels({category: 'EVENT', variantType: 'EVENT'})).toEqual([
      'Event',
    ])
  })

  it.each([
    ['relic-0292', 'Color', 'primary colors'],
    ['relic-0292', 'Paintover', '25% chance of -1'],
    ['relic-0243', 'Mind Barrier', 'Aliemus Generation +50%'],
    ['relic-0243', 'Crumble', 'lose 10% of current HP'],
    ['relic-0275', 'Slumber', 'additionally accumulate 1'],
  ])('opens %s %s at the exact event effect', async (id, name, effect) => {
    const {fullData, item} = await loadFixture(id)
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RelicDetailModal fullData={fullData} item={item} onClose={vi.fn()} />
      </MemoryRouter>,
    )
    await user.click((await screen.findAllByRole('button', {name}))[0])
    const trail = await screen.findByRole('dialog', {name: 'Database reference details'})
    await waitFor(() => {
      expect(trail).toHaveTextContent(effect)
    })
  })

  it('opens the owner form reference from Godking’s Dimensional Image', async () => {
    const item = getRelicById('relic-0352')
    const fullData = await dbDetailRegistry.relic.loadRecord('relic-0352')
    if (!item || !fullData) throw new Error('Missing Godking Dimensional Image')
    const user = userEvent.setup()
    const lookup = createDatabaseDetailCatalogLookup({
      awakeners: [],
      orisons: [],
      relics: [item],
      wheels: [],
    })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          {dbDetailRegistry.relic.render({
            item: {kind: 'relic', item},
            lookup,
            navigation: null,
            navigationPort: {close: vi.fn(), select: vi.fn(), updateState: vi.fn()},
            record: fullData,
          })}
        </Suspense>
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', {name: 'Stars Surge'}, {timeout: 3000}))
    const details = await screen.findByRole(
      'dialog',
      {name: 'Database reference details'},
      {timeout: 3000},
    )
    expect(within(details).getByText('Stars Surge')).toBeInTheDocument()
    expect(details).toHaveTextContent('Base attack')
  })

  it('loads an ordinary owned relic without fetching the owner record', async () => {
    const loadRecord = vi.spyOn(recordRepository, 'loadPublicRecord')
    try {
      const record = await dbDetailRegistry.relic.loadRecord('relic-0001')
      expect(record?.ownerAwakenerId).toBe('awakener-0001')
      expect(loadRecord).not.toHaveBeenCalledWith('awakeners', 'awakener-0001')
    } finally {
      loadRecord.mockRestore()
    }
  })

  it('adds honest ordinals when a family repeats variant labels', async () => {
    const {fullData} = await loadFixture('relic-0113')
    const labels = buildRelicVariantLabels(fullData.variants)
    expect(labels.get('relic-variant-0138')).toBe('Pendulum — Variant 1')
    expect(labels.get('relic-variant-0146')).toBe('Pendulum — Variant 9')
  })

  it('uses descriptive source names when repeated labels can be honestly distinguished', async () => {
    const {fullData} = await loadFixture('relic-0171')
    const labels = buildRelicVariantLabels(fullData.variants)
    expect(labels.get('relic-variant-0256')).toBe('Pendulum — Gateway of All Realms α')
    expect(labels.get('relic-variant-0264')).toBe('Pendulum — Gateway of All Realms ι')
  })

  it('exposes the distinguishing names of newly consolidated family variants', async () => {
    const {fullData} = await loadFixture('relic-0067')
    const labels = buildRelicVariantLabels(fullData.variants)

    expect(labels.get('relic-variant-0074')).toBe('Event - Special — Argent Return: Birth')
    expect(labels.get('relic-variant-0080')).toBe('Event - Special — Argent Return: Sorrow')
  })

  it('defensively renders the family default for an invalid controlled variant', async () => {
    const {fullData, item} = await loadFixture('relic-0207')
    const onRelicVariantChange = vi.fn()
    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={onRelicVariantChange}
          selectedVariantId='relic-variant-9999'
        />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', {name: 'Effect'})).toBeInTheDocument()
    expect(screen.getByRole('heading', {name: 'Lore'})).toBeInTheDocument()
    expect(screen.getByRole('combobox', {name: 'Relic variant switcher'})).toHaveValue(
      fullData.defaultVariantId,
    )
    expect(onRelicVariantChange).not.toHaveBeenCalled()
  })

  it('shows both set bonuses and updates the contribution for the forged variant', async () => {
    const {fullData, item} = await loadFixture('relic-0330')
    const forgedVariant = fullData.variants.find((variant) => variant.tier === 'Gold')
    expect(fullData.variants).toHaveLength(2)
    if (!forgedVariant) throw new Error('Missing forged Blooming Hour variant')

    const modal = (selectedVariantId?: string) => (
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          selectedVariantId={selectedVariantId}
        />
      </MemoryRouter>
    )
    const view = render(modal())
    expect(screen.getByText('Intertwine', {exact: true})).toBeVisible()
    expect(screen.getByRole('heading', {name: 'Relic Set: Intertwine'})).toBeVisible()
    expect(screen.getByText('This variant contributes 1 point.')).toBeVisible()
    expect(screen.getByText('3 points', {selector: 'dt'})).toBeVisible()
    expect(screen.getByText('6 points', {selector: 'dt'})).toBeVisible()

    view.rerender(modal(forgedVariant.id))
    expect(screen.getByText('This variant contributes 2 points.')).toBeVisible()
  })

  it('keeps the Rail IV Camera in the family and renders its censored name as glyphs', async () => {
    setModalViewport(390)
    const {fullData, item} = await loadFixture('relic-0200')
    expect(fullData.variants).toHaveLength(4)
    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          selectedVariantId='relic-variant-0625'
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('option', {name: 'Rail Difficulty IV'})).toBeInTheDocument()
    expect(screen.getAllByRole('img', {name: 'Redacted lore text'}).length).toBeGreaterThan(0)
    expect(screen.queryByText(/@4 Camera/)).not.toBeInTheDocument()
  })

  it('falls back to non-empty family Effect and Lore when variant fields are blank', async () => {
    const {fullData, item} = await loadFixture('relic-0207')
    const firstVariant = fullData.variants[0]
    const recordWithBlankVariantText = {
      ...fullData,
      descriptionTemplate: 'Family fallback effect.',
      lore: 'Family fallback lore.',
      variants: [
        {...firstVariant, descriptionTemplate: '   ', lore: ''},
        ...fullData.variants.slice(1),
      ],
    }

    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={recordWithBlankVariantText}
          item={item}
          onClose={vi.fn()}
          selectedVariantId={firstVariant.id}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Family fallback effect.')).toBeInTheDocument()
    expect(screen.getByText('Family fallback lore.')).toBeInTheDocument()
  })

  it('updates exact Effect and Lore content when the controlled variant changes', async () => {
    const user = userEvent.setup()
    const {fullData, item} = await loadFixture('relic-0207')
    const firstVariant = fullData.variants[0]
    const secondVariant = fullData.variants[1]
    const recordWithDistinctText = {
      ...fullData,
      variants: [
        {...firstVariant, descriptionTemplate: 'First exact effect.', lore: 'First exact lore.'},
        {...secondVariant, descriptionTemplate: 'Second exact effect.', lore: 'Second exact lore.'},
        ...fullData.variants.slice(2),
      ],
    }

    function ControlledRelicDetail() {
      const [selectedVariantId, setSelectedVariantId] = useState(firstVariant.id)
      return (
        <RelicDetailModal
          fullData={recordWithDistinctText}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={(variantId) => {
            if (variantId) setSelectedVariantId(variantId)
          }}
          selectedVariantId={selectedVariantId}
        />
      )
    }

    render(
      <MemoryRouter>
        <ControlledRelicDetail />
      </MemoryRouter>,
    )

    expect(screen.getByText('First exact effect.')).toBeInTheDocument()
    expect(screen.getByText('First exact lore.')).toBeInTheDocument()
    await user.selectOptions(
      screen.getByRole('combobox', {name: 'Relic variant switcher'}),
      secondVariant.id,
    )
    expect(screen.getByText('Second exact effect.')).toBeInTheDocument()
    expect(screen.getByText('Second exact lore.')).toBeInTheDocument()
    expect(screen.queryByText('First exact effect.')).not.toBeInTheDocument()
  })

  it('uses exact variant type metadata and does not invent missing rarity or category metadata', async () => {
    const {fullData, item} = await loadFixture('relic-0207')
    const categorylessVariant = fullData.variants.find(
      (variant) => !variant.category && !variant.rarity,
    )
    if (!categorylessVariant) throw new Error('Missing categoryless relic variant fixture')

    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          selectedVariantId={categorylessVariant.id}
        />
      </MemoryRouter>,
    )

    expect(screen.getByText('Awakener Mechanic')).toBeInTheDocument()
    expect(screen.queryByText(fullData.relicType)).not.toBeInTheDocument()
    expect(screen.queryByText('N')).not.toBeInTheDocument()
    expect(screen.queryByText('Astral Reign')).not.toBeInTheDocument()
    expect(screen.queryByText('Faded Legacy')).not.toBeInTheDocument()
  })

  it('renders a single variant with the same rail copy and row treatment as larger families', async () => {
    const user = userEvent.setup()
    const {fullData, item} = await loadFixture('relic-0001')
    const onSelectAwakener = vi.fn()
    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={vi.fn()}
          onSelectAwakener={onSelectAwakener}
          selectedVariantId={fullData.defaultVariantId}
        />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('combobox', {name: 'Relic variant switcher'})).not.toBeInTheDocument()
    const variantRail = screen.getByRole('region', {name: 'Relic variants'})
    expect(variantRail).toHaveTextContent('Variants')
    expect(variantRail).toHaveTextContent('1 recorded')
    expect(variantRail).not.toHaveTextContent('Edition')
    expect(variantRail).not.toHaveTextContent('One recorded version')
    expect(variantRail).toHaveClass('h-52')
    expect(
      screen.getByRole('button', {name: 'Select relic variant Dimensional Image'}),
    ).toHaveClass('min-h-10', 'text-left')
    expect(screen.queryByText('SSR')).not.toBeInTheDocument()
    expect(document.querySelector('aside')).toHaveClass('w-[12rem]')
    expect(document.querySelector('aside')).not.toHaveClass('w-[21rem]')
    expect(document.querySelector('aside img')).toHaveClass('max-h-full', 'max-w-full')
    expect(document.querySelector('aside img')).not.toHaveClass('h-full', 'w-full')
    const desktopArtButton = document.querySelector('aside button')
    expect(desktopArtButton).toHaveClass('p-4')
    expect(desktopArtButton).not.toHaveClass('p-10', 'lg:p-14')
    await user.click(screen.getByRole('button', {name: '24'}))
    expect(onSelectAwakener).toHaveBeenCalledWith({id: 'awakener-0001', name: '24'}, 'overview')
  })

  it('changes exact variants with the desktop rail and mobile switcher', async () => {
    const user = userEvent.setup()
    const {fullData, item} = await loadFixture('relic-0229')
    const onRelicVariantChange = vi.fn()
    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={onRelicVariantChange}
          selectedVariantId={fullData.defaultVariantId}
        />
      </MemoryRouter>,
    )

    const secondVariant = fullData.variants[1]
    const secondVariantLabel =
      buildRelicVariantLabels(fullData.variants).get(secondVariant.id) ?? secondVariant.label
    await user.click(
      screen.getByRole('button', {name: `Select relic variant ${secondVariantLabel}`}),
    )
    expect(onRelicVariantChange).toHaveBeenCalledWith(secondVariant.id)
    await user.selectOptions(
      screen.getByRole('combobox', {name: 'Relic variant switcher'}),
      fullData.variants[3]?.id ?? '',
    )
    expect(screen.getByRole('combobox', {name: 'Relic variant switcher'})).toHaveClass(
      'appearance-none',
      'pr-11',
    )
    expect(onRelicVariantChange).toHaveBeenCalledWith(fullData.variants[3]?.id)
  })

  it('moves between variants with ArrowUp and ArrowDown without wrapping', async () => {
    const {fullData, item} = await loadFixture('relic-0229')
    const firstVariant = fullData.variants[0]
    const secondVariant = fullData.variants[1]
    const onRelicVariantChange = vi.fn()

    function ControlledRelicDetail() {
      const [selectedVariantId, setSelectedVariantId] = useState(firstVariant.id)
      return (
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={(variantId) => {
            onRelicVariantChange(variantId)
            if (variantId) setSelectedVariantId(variantId)
          }}
          selectedVariantId={selectedVariantId}
        />
      )
    }

    render(
      <MemoryRouter>
        <ControlledRelicDetail />
      </MemoryRouter>,
    )

    fireEvent.keyDown(window, {key: 'ArrowUp'})
    expect(onRelicVariantChange).not.toHaveBeenCalled()

    const modalHeading = document.querySelector('[data-detail-modal-shell] h3')
    if (!modalHeading) {
      throw new Error('Expected the relic detail heading')
    }
    fireEvent.keyDown(modalHeading, {key: 'ArrowDown'})
    expect(onRelicVariantChange).toHaveBeenLastCalledWith(secondVariant.id)

    fireEvent.keyDown(window, {key: 'ArrowUp'})
    expect(onRelicVariantChange).toHaveBeenLastCalledWith(firstVariant.id)
    expect(onRelicVariantChange).toHaveBeenCalledTimes(2)

    for (let index = 1; index < fullData.variants.length; index += 1) {
      fireEvent.keyDown(window, {key: 'ArrowDown'})
    }
    expect(onRelicVariantChange).toHaveBeenLastCalledWith(fullData.variants.at(-1)?.id)
    fireEvent.keyDown(window, {key: 'ArrowDown'})
    expect(onRelicVariantChange).toHaveBeenCalledTimes(fullData.variants.length + 1)
  })

  it('leaves arrow keys to the focused native variant selector', async () => {
    const {fullData, item} = await loadFixture('relic-0229')
    const onRelicVariantChange = vi.fn()

    render(
      <MemoryRouter>
        <RelicDetailModal
          fullData={fullData}
          item={item}
          onClose={vi.fn()}
          onRelicVariantChange={onRelicVariantChange}
          selectedVariantId={fullData.defaultVariantId}
        />
      </MemoryRouter>,
    )

    fireEvent.keyDown(screen.getByRole('combobox', {name: 'Relic variant switcher'}), {
      key: 'ArrowDown',
    })
    expect(onRelicVariantChange).not.toHaveBeenCalled()
  })

  it('mounts one relic art image at either responsive detail-art slot', async () => {
    const {fullData, item} = await loadFixture('relic-0001')
    render(
      <MemoryRouter>
        <RelicDetailModal fullData={fullData} item={item} onClose={vi.fn()} />
      </MemoryRouter>,
    )

    expect(document.querySelector('[data-detail-art-viewport="desktop"]')).not.toBeNull()
    expect(screen.getAllByRole('button', {name: /view full art/i})).toHaveLength(1)

    setModalViewport(767)

    expect(document.querySelector('[data-detail-art-viewport="desktop"]')).toBeNull()
    expect(screen.getAllByRole('button', {name: /view full art/i})).toHaveLength(1)
  })
})
