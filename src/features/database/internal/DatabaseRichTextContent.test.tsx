import {fireEvent, render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import type {AwakenerOverlayRecord} from '@/domain/awakener-source-schema'
import type {ResolvedDatabaseReferenceLayer} from '@/domain/database-reference-layer'
import {
  buildGlobalDatabaseReferenceLayer,
  buildPosseDatabaseDescriptionRecord,
} from '@/domain/global-database-reference-layer'
import {loadPublicPosseDetailById} from '@/domain/public-detail-record-adapters'

import {DatabaseRichTextContent} from './DatabaseRichTextContent'

const TEST_OVERLAY: AwakenerOverlayRecord = {
  id: 'overlay.test.counter',
  displayName: 'Counter',
  overlayType: 'mechanic',
  aliases: ['Counter Buff'],
  descriptionTemplate: 'Counter overlay text.',
  descriptionArgs: {},
}

function buildReferenceLayer(): ResolvedDatabaseReferenceLayer {
  return {
    accessibleOverlays: [TEST_OVERLAY],
    cardNames: new Set(['Strike']),
    overlayByName: new Map([
      ['counter', TEST_OVERLAY],
      ['counter buff', TEST_OVERLAY],
    ]),
    referenceInfoById: new Map(),
    referenceInfoByName: new Map(),
  }
}

describe('DatabaseRichTextContent', () => {
  it('styles exact overlay references as mechanics and leaves a missing id inert', () => {
    const onSkillClick = vi.fn()
    const base = TEST_OVERLAY
    const referenceLayer = buildReferenceLayer()
    referenceLayer.referenceInfoById.set(base.id, {
      kind: 'overlay',
      id: base.id,
      name: base.displayName,
      label: 'Mechanic',
      description: base.descriptionTemplate,
      record: base,
      descriptionRank: undefined,
      descriptionMaxRank: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
    })
    render(
      <DatabaseRichTextContent
        referenceLayer={referenceLayer}
        onSkillClick={onSkillClick}
        showTagIcons={false}
        skillLevel={1}
        stats={null}
        text='{overlay:overlay.test.counter|Exact Counter} {overlay:overlay.test.missing|Counter}'
        variant='inline'
      />,
    )
    expect(screen.queryByRole('button', {name: 'Counter'})).not.toBeInTheDocument()
    const exact = screen.getByRole('button', {name: 'Exact Counter'})
    expect(exact).toHaveClass('whitespace-nowrap')
    fireEvent.click(exact)
    expect(onSkillClick).toHaveBeenCalledWith(
      'Exact Counter',
      expect.any(Object),
      'overlay',
      base.id,
    )
  })

  it('updates both STR steal previews while keeping the original reference token mounted', async () => {
    const posse = await loadPublicPosseDetailById('posse-0037')
    if (!posse) throw new Error('Missing Cruel Homage')
    const referenceLayer = buildGlobalDatabaseReferenceLayer()
    const view = (primordiaChaos: boolean, realmMastery: number, ownedPosseCount = 0) => {
      const formulaContext = {
        accountLevel: 1,
        ownedPosseCount,
        possePreview: {primordiaChaos, pureRealm: false, realmMastery},
      }
      return (
        <DatabaseRichTextContent
          formulaContext={formulaContext}
          record={buildPosseDatabaseDescriptionRecord(posse, formulaContext)}
          referenceLayer={referenceLayer}
          showTagIcons={false}
          skillLevel={1}
          stats={null}
          variant='inline'
        />
      )
    }

    const {rerender, container} = render(view(false, 401))
    const steal = screen.getByText('Steal')
    expect(container).not.toHaveTextContent('with one living enemy')

    rerender(view(true, 401))
    expect(screen.getByText('Steal')).toBe(steal)
    const loss = screen.getAllByText('3').find((node) => node.title.includes('Utility Primordia'))
    expect(loss).toHaveAttribute('title', expect.stringContaining('ceil(2.48 × (1 + 20.05%)) = 3'))
    expect(container).toHaveTextContent('STR▼ on each enemy')
    const gain = screen.getByText('4')
    expect(gain).toHaveAttribute('title', expect.stringContaining('then round up once'))
    expect(gain).toHaveAttribute('title', expect.stringContaining('ceil(2.48 × (1 + 40.1%)) = 4'))

    rerender(view(true, 1_000))
    expect(screen.getByText('4')).toBe(loss)
    expect(screen.getByText('5')).toBe(gain)
    expect(gain).toHaveAttribute('title', expect.stringContaining('ceil(2.48 × (1 + 100%)) = 5'))

    rerender(view(true, 401, 57))
    expect(screen.getByText('4 (7)')).toBe(gain)

    rerender(view(false, 1_000))
    expect(container).not.toHaveTextContent('with one living enemy')
    expect(screen.getByText('Steal')).toBe(steal)
  })

  it('renders mixed interactive rich-text tokens from the reference layer and appended footer text', () => {
    const onSkillClick = vi.fn()
    const onMechanicClick = vi.fn()

    render(
      <DatabaseRichTextContent
        keywordFooterText='Retain {Counter Buff}.'
        onMechanicClick={onMechanicClick}
        onSkillClick={onSkillClick}
        referenceLayer={buildReferenceLayer()}
        showTagIcons={false}
        skillLevel={1}
        stats={null}
        text='Gain {Strike} and {Counter}.'
        variant='inline'
      />,
    )

    expect(screen.getByText(/^Gain$/)).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Strike'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Counter'})).toBeInTheDocument()
    expect(screen.getByText(/^Retain$/)).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Counter Buff'})).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: 'Strike'}))
    fireEvent.click(screen.getByRole('button', {name: 'Counter Buff'}))

    expect(onSkillClick).toHaveBeenCalledWith('Strike', expect.any(Object))
    expect(onMechanicClick).toHaveBeenCalledWith(TEST_OVERLAY, expect.any(Object))
  })

  it('keeps only adjacent punctuation in the reference layout group without changing the label or text', () => {
    const onSkillClick = vi.fn()
    const {container} = render(
      <DatabaseRichTextContent
        onMechanicClick={vi.fn()}
        onSkillClick={onSkillClick}
        referenceLayer={buildReferenceLayer()}
        showTagIcons={false}
        skillLevel={1}
        stats={null}
        text='Use ({Strike}), then <bold:{Counter}!> Leave {Counter Buff} .'
        variant='inline'
      />,
    )

    const strike = screen.getByRole('button', {name: 'Strike'})
    const counter = screen.getByRole('button', {name: 'Counter'})
    expect(strike.nextElementSibling?.textContent).toBe('),')
    expect(counter.nextElementSibling?.textContent).toBe('!')
    expect(counter.closest('strong')).not.toBeNull()
    expect(screen.getByRole('button', {name: 'Counter Buff'}).nextElementSibling?.textContent).toBe(
      ' .',
    )
    expect(container.textContent).toBe('Use (Strike), then Counter! Leave Counter Buff .')
    fireEvent.click(strike)
    expect(onSkillClick).toHaveBeenCalledWith('Strike', expect.any(Object))
  })

  it('uses record descriptions ahead of fallback text at the component seam', () => {
    render(
      <DatabaseRichTextContent
        keywordFooterText='Footer text.'
        record={{
          id: 'skill.test.strike',
          ownerAwakenerId: 1,
          kind: 'strike',
          displayName: 'Strike',
          descriptionTemplate: 'Record text.',
          descriptionArgs: {},
          cardKeywords: [],
          variants: [],
        }}
        referenceLayer={buildReferenceLayer()}
        showTagIcons={false}
        skillLevel={1}
        stats={null}
        text='Fallback text.'
        variant='inline'
      />,
    )

    expect(screen.getByText('Record text.')).toBeInTheDocument()
    expect(screen.getByText('Footer text.')).toBeInTheDocument()
    expect(screen.queryByText('Fallback text.')).not.toBeInTheDocument()
  })

  it('renders formatted float description args next to mechanic references', () => {
    const {container} = render(
      <DatabaseRichTextContent
        record={{
          id: 'wheel.test.fragrant-morphogenesis',
          kind: 'wheel',
          displayName: 'Fragrant Morphogenesis',
          descriptionTemplate: 'Cause +[Float:StateArg2]% {Embryo Fusion}.',
          descriptionArgs: {
            StateArg2: {
              kind: 'scaling',
              values: ['0.9', '1.1', '1.3', '1.5'],
            },
          },
        }}
        referenceLayer={{
          ...buildReferenceLayer(),
          accessibleOverlays: [
            {
              id: 'overlay.global.embryo-fusion',
              displayName: 'Embryo Fusion',
              overlayType: 'mechanic',
              aliases: [],
              descriptionTemplate: 'Embryo Fusion text.',
              descriptionArgs: {},
            },
          ],
          overlayByName: new Map(),
        }}
        showTagIcons={false}
        skillLevel={4}
        stats={null}
        variant='inline'
      />,
    )

    expect(container).toHaveTextContent('Cause +1.5% Embryo Fusion.')
    expect(container).not.toHaveTextContent('[Float:StateArg2]')
  })

  it('renders lore redaction markers inside rich text descriptions', () => {
    render(
      <DatabaseRichTextContent
        referenceLayer={buildReferenceLayer()}
        showTagIcons={false}
        skillLevel={1}
        stats={null}
        text='A human in the early stages of the "@2 Ritual."'
        variant='inline'
      />,
    )

    expect(screen.queryByText(/@2/)).not.toBeInTheDocument()
    expect(screen.getByRole('img', {name: 'Redacted lore text'})).toBeInTheDocument()
    expect(screen.getByText(/Ritual/)).toBeInTheDocument()
  })
})
