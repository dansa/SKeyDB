import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import {makeTestAwakener} from '@/features/database/internal/database-test-fixtures'

import {AwakenerDetailSprite} from './AwakenerDetailSprite'
import {createSpriteRenderer} from './runtime/create-sprite-renderer'
import {loadSpriteModel, type SpriteModelSource} from './sprite-assets'
import {DEFAULT_SPRITE_CLIP_OPTIONS, getSpriteClipDuration, type SpriteRig} from './sprite-rig'
import {writeSpriteSceneOptions} from './sprite-scene-preferences'

vi.mock('./sprite-assets', () => ({loadSpriteModel: vi.fn()}))
vi.mock('./runtime/create-sprite-renderer', () => ({createSpriteRenderer: vi.fn()}))

const awakener = makeTestAwakener({id: 1, ingameId: 'B01', name: 'thais'})
const spriteSource: SpriteModelSource = {
  base: new URL('https://assets.example.org/sprites/v1/'),
  model: {
    atlas: 'rigs/B01/body.atlas',
    binary: 'rigs/B01/body.skel',
    initialAnimation: 'Idle_1',
    effects: {},
    sequences: {},
  },
}
const rig: SpriteRig = {
  initialAnimation: 'Idle_1',
  clips: [
    {name: 'Exalt', duration: 2.2, hasCamera: true, hasEffects: false},
    {
      name: 'ExSkill',
      duration: 6.43,
      hasEffects: true,
      hasCamera: true,
      sequence: {duration: 7.13, travelSupported: true},
    },
    {name: 'Idle_1', duration: 2, hasCamera: false, hasEffects: false},
    {name: 'PVPDefence', duration: 1.67, hasCamera: false, hasEffects: false},
  ],
  slots: ['hair_h', 'hair_f', 'skirt_c'],
}
const configure = vi.fn()
const dispose = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  writeSpriteSceneOptions(DEFAULT_SPRITE_CLIP_OPTIONS)
  vi.mocked(loadSpriteModel).mockImplementation(async (id) => (id === 'B01' ? spriteSource : null))
  vi.mocked(createSpriteRenderer).mockImplementation((_canvas, _source, events) => ({
    ready: Promise.resolve(rig),
    configure: (scene) => {
      configure(scene)
      events.onPlayback({
        time: 0,
        duration: getSpriteClipDuration(scene.clip, scene.options),
        isPlaying: false,
        speed: 1,
      })
    },
    togglePlaying: vi.fn(),
    seek: vi.fn(),
    setSpeed: vi.fn(),
    snapshot: vi.fn(),
    record: vi.fn(),
    canRecord: true,
    dispose,
  }))
})

describe('AwakenerDetailSprite', () => {
  it('lists clips discovered by the renderer and starts on its preferred idle', async () => {
    const {unmount} = render(<AwakenerDetailSprite awakener={awakener} />)

    expect(await screen.findByRole('button', {name: /^Idle_1/})).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('button', {name: /^PVPDefence/})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /ExSkill.*Effects · Sequence · Camera/})).toBeVisible()
    expect(screen.getByRole('option', {name: 'ExSkill · Effects +'})).toHaveValue('ExSkill')
    expect(screen.getByRole('option', {name: 'Exalt · Camera'})).toHaveValue('Exalt')
    expect(screen.queryByRole('button', {name: 'Full sequence'})).toBeNull()
    expect(loadSpriteModel).toHaveBeenCalledWith('B01', expect.any(AbortSignal))
    unmount()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('sends clip options to the renderer and shows its updated duration', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: /^ExSkill/}))
    const sequence = screen.getByRole('button', {name: 'Full sequence'})
    expect(screen.getByRole('slider', {name: 'Animation time'})).toHaveAttribute('max', '6.43')

    fireEvent.click(sequence)
    expect(sequence).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('slider', {name: 'Animation time'})).toHaveAttribute('max', '7.13')
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({
        clip: expect.objectContaining({name: 'ExSkill'}),
        options: expect.objectContaining({sequence: true}),
      }),
    )

    fireEvent.click(screen.getByRole('button', {name: /^Exalt/}))
    expect(screen.queryByRole('button', {name: 'Full sequence'})).toBeNull()
    expect(screen.getByRole('button', {name: 'Battle camera'})).toBeInTheDocument()
  })

  it('filters slots and sends their visibility to the renderer', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: 'Body parts'}))
    fireEvent.change(screen.getByRole('searchbox', {name: 'Filter slot names'}), {
      target: {value: 'hair'},
    })
    const slots = within(screen.getByRole('region', {name: 'Body parts'}))
    expect(slots.getAllByRole('checkbox')).toHaveLength(2)

    fireEvent.click(slots.getByRole('checkbox', {name: 'hair_h'}))
    expect(slots.getByText('1 hidden')).toBeInTheDocument()
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({
        hiddenSlots: new Set(['hair_h']),
      }),
    )
  })

  it('resets the viewport when choosing a framing mode', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    const trigger = await screen.findByLabelText('Fit view (Character)')
    fireEvent.click(screen.getByRole('button', {name: 'Zoom in'}))
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({framing: 'character', view: expect.objectContaining({zoom: 1.25})}),
    )

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', {name: 'Full scene'}))
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({framing: 'scene', view: {zoom: 1, x: 0, y: 0}}),
    )
    expect(trigger).toHaveAccessibleName('Fit view (Full scene)')
    expect(trigger).toHaveFocus()
  })

  it('pans the live viewport with directional buttons and arrow keys', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    const trigger = await screen.findByLabelText('Pan sprite')
    fireEvent.click(trigger)
    const right = screen.getByRole('button', {name: 'Pan right'})
    fireEvent.click(right)
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 40, y: 0}}),
    )

    right.focus()
    fireEvent.keyDown(right, {key: 'ArrowUp'})
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 40, y: -40}}),
    )
    fireEvent.keyDown(right, {key: 'Escape'})
    expect(trigger).toHaveFocus()
    expect(trigger.closest('details')).not.toHaveAttribute('open')
  })

  it('keeps scene choices when opening a different awakener', async () => {
    vi.mocked(loadSpriteModel).mockResolvedValue(spriteSource)
    const {rerender} = render(<AwakenerDetailSprite awakener={awakener} />)
    fireEvent.click(await screen.findByRole('button', {name: /^ExSkill/}))
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    fireEvent.click(screen.getByRole('button', {name: 'Battle camera'}))

    rerender(
      <AwakenerDetailSprite awakener={makeTestAwakener({id: 2, ingameId: 'D03', name: 'tinct'})} />,
    )
    fireEvent.click(await screen.findByRole('button', {name: /^ExSkill/}))
    expect(screen.getByRole('button', {name: 'Skill effects'})).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', {name: 'Battle camera'})).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('shows an empty state without loading the runtime for an unmapped awakener', async () => {
    render(
      <AwakenerDetailSprite
        awakener={makeTestAwakener({id: 2, ingameId: 'C20', name: 'vivian'})}
      />,
    )

    expect(await screen.findByText('No sprite is available for Vivian yet.')).toBeInTheDocument()
    expect(createSpriteRenderer).not.toHaveBeenCalled()
  })

  it('allows retry after an asset fetch failure', async () => {
    vi.mocked(loadSpriteModel).mockRejectedValueOnce(new Error('Unavailable'))
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: 'Retry'}))
    await waitFor(() => {
      expect(createSpriteRenderer).toHaveBeenCalledOnce()
    })
    expect(await screen.findByRole('button', {name: /^Idle_1/})).toBeInTheDocument()
  })
})
