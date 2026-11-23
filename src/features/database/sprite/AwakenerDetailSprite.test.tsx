import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {makeTestAwakener} from '@/features/database/internal/database-test-fixtures'

import {AwakenerDetailSprite} from './AwakenerDetailSprite'
import {createSpriteRenderer} from './runtime/create-sprite-renderer'
import {loadSpriteModel, loadSpriteSkin, type SpriteModelSource} from './sprite-assets'
import {DEFAULT_SPRITE_CLIP_OPTIONS, getSpriteClipDuration, type SpriteRig} from './sprite-rig'
import {writeSpriteSceneOptions} from './sprite-scene-preferences'

vi.mock('./sprite-assets', () => ({loadSpriteModel: vi.fn(), loadSpriteSkin: vi.fn()}))
vi.mock('./runtime/create-sprite-renderer', () => ({createSpriteRenderer: vi.fn()}))
vi.mock('./runtime/sprite-export', () => ({checkWebpEncoding: async () => false}))

const awakener = makeTestAwakener({id: 1, ingameId: 'B01', name: 'thais'})
const spriteSource: SpriteModelSource = {
  base: new URL('https://assets.example.org/sprites/v1/'),
  ingameId: 'B01',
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
    {name: 'Exalt', duration: 2.2, hasEffects: false},
    {
      name: 'ExSkill',
      duration: 6.43,
      hasEffects: true,
      sequence: {duration: 7.13, travelSupported: true},
    },
    {name: 'Idle_1', duration: 2, hasEffects: false},
    {name: 'PVPDefence', duration: 1.67, hasEffects: false},
  ],
  slots: ['hair_h', 'hair_f', 'skirt_c'],
}
const configure = vi.fn()
const dispose = vi.fn()
const exportSize = {width: 720, height: 480}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(loadSpriteSkin).mockReset()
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
    readExportSize: () => exportSize,
    subscribeExportSize: () => () => undefined,
    snapshot: vi.fn(),
    record: vi.fn(),
    canRecordWebm: true,
    dispose,
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AwakenerDetailSprite', () => {
  it('keeps drawer Escape inside the sprite viewer and restores focus on dismissal', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    render(<AwakenerDetailSprite awakener={awakener} />)
    await screen.findByRole('button', {name: /^Idle_1/})

    const tools = screen.getByRole('button', {name: /^Tools$/, expanded: false})
    fireEvent.click(tools)
    const drawer = screen.getByRole('dialog', {name: 'Sprite tools'})
    const close = within(drawer).getByRole('button', {name: 'Close sprite tools'})
    expect(close).toHaveFocus()

    const outsideKeydown = vi.fn()
    window.addEventListener('keydown', outsideKeydown)
    try {
      fireEvent.keyDown(close, {key: 'Escape'})
      expect(outsideKeydown).not.toHaveBeenCalled()
      fireEvent(drawer, new Event('cancel', {cancelable: true}))
      expect(screen.queryByRole('dialog', {name: 'Sprite tools'})).toBeNull()
      expect(tools).toHaveFocus()
    } finally {
      window.removeEventListener('keydown', outsideKeydown)
    }
  })

  it('shows actual output dimensions for presets below and above the recommendation', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    const rail = within(await screen.findByRole('complementary', {name: 'Sprite options'}))
    fireEvent.click(rail.getByRole('button', {name: /^Tools$/}))
    fireEvent.click(rail.getByRole('button', {name: /^Export$/}))

    const size = rail.getByRole('combobox', {name: 'Long edge'})
    expect(size).toHaveValue('0')
    expect(size).toHaveAccessibleDescription('720 × 480 px')
    fireEvent.change(size, {target: {value: '256'}})
    expect(size).toHaveAccessibleDescription('256 × 171 px')
    fireEvent.change(size, {target: {value: '1024'}})
    expect(size).toHaveValue('1024')
    expect(size).toHaveAccessibleDescription('1024 × 683 px')
    fireEvent.change(size, {target: {value: '0'}})
    expect(size).toHaveAccessibleDescription('720 × 480 px')
  })

  it('lists clips discovered by the renderer and starts on its preferred idle', async () => {
    const {unmount} = render(<AwakenerDetailSprite awakener={awakener} />)

    expect(await screen.findByRole('button', {name: /^Idle_1/})).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('button', {name: /^PVPDefence/})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /ExSkill.*Effects · Sequence/})).toBeVisible()
    expect(screen.getByRole('option', {name: 'ExSkill · Effects +'})).toHaveValue('ExSkill')
    expect(screen.getByRole('option', {name: 'Exalt'})).toHaveValue('Exalt')
    expect(screen.queryByRole('button', {name: 'Full sequence'})).toBeNull()
    expect(screen.queryByLabelText(/^Skin \(/)).toBeNull()
    expect(loadSpriteModel).toHaveBeenCalledWith('B01', expect.any(AbortSignal))
    unmount()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('loads an alternate rig on selection and keeps the skin picker usable if loading fails', async () => {
    const skin = {label: 'Reviewed outfit', manifest: 'skins/B01/B01S01/manifest.json'}
    const alternate = {
      ...spriteSource,
      model: {...spriteSource.model, binary: 'skins/B01/B01S01/body.skel'},
    }
    vi.mocked(loadSpriteModel).mockResolvedValue({...spriteSource, skins: {B01S01: skin}})
    vi.mocked(loadSpriteSkin)
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce(alternate)

    render(<AwakenerDetailSprite awakener={awakener} />)
    const picker = await screen.findByLabelText('Skin (Default skin)')
    expect(picker).toHaveTextContent('Default skin')
    expect(picker.closest('.sprite-stage-tools')).not.toBeNull()
    expect(loadSpriteSkin).not.toHaveBeenCalled()
    await screen.findByRole('button', {name: /^Idle_1/})

    const defaultCanvas = screen.getByRole('img', {name: 'Thais sprite'})
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('button', {name: 'Reviewed outfit'}))
    const retry = await screen.findByRole('button', {name: 'Retry'})
    expect(picker).toHaveTextContent('Reviewed outfit')
    expect(picker).toHaveFocus()
    fireEvent.click(retry)
    expect(await screen.findByRole('img', {name: 'Thais · Reviewed outfit sprite'})).toBeVisible()
    await waitFor(() => {
      expect(createSpriteRenderer).toHaveBeenLastCalledWith(
        expect.any(HTMLCanvasElement),
        alternate,
        expect.any(Object),
      )
    })
    expect(loadSpriteSkin).toHaveBeenLastCalledWith(
      expect.objectContaining({base: spriteSource.base, ingameId: spriteSource.ingameId}),
      skin,
      expect.any(AbortSignal),
    )

    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('button', {name: 'Default skin'}))
    const restoredCanvas = await screen.findByRole('img', {name: 'Thais sprite'})
    expect(restoredCanvas).toBeVisible()
    expect(restoredCanvas).not.toBe(defaultCanvas)
    expect(screen.getByLabelText('Skin (Default skin)')).toBe(picker)
    expect(loadSpriteSkin).toHaveBeenCalledTimes(2)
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
    expect(screen.queryByRole('button', {name: 'Battle camera'})).not.toBeInTheDocument()
  })

  it('filters slots and sends their visibility to the renderer', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: 'Parts'}))
    fireEvent.change(screen.getByRole('searchbox', {name: 'Filter slot names'}), {
      target: {value: 'hair'},
    })
    const slots = within(screen.getByRole('region', {name: 'Parts'}))
    expect(slots.getAllByRole('checkbox')).toHaveLength(2)

    fireEvent.click(slots.getByRole('checkbox', {name: 'hair_h'}))
    expect(slots.getByText('1 hidden')).toBeInTheDocument()
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({
        hiddenSlots: new Set(['hair_h']),
      }),
    )
  })

  it('resets zoom and pan directly and offers scene fit while effects are enabled', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    const pan = await screen.findByLabelText('Pan sprite')
    fireEvent.click(screen.getByRole('button', {name: 'Zoom in'}))
    fireEvent.click(pan)
    fireEvent.click(screen.getByRole('button', {name: 'Pan right'}))
    const reset = screen.getByRole('button', {name: 'Reset view to 100%'})
    expect(reset).toHaveTextContent('125%')
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({framing: 'character', view: {zoom: 1.25, x: 40, y: 0}}),
    )
    fireEvent.click(reset)
    expect(reset).toHaveTextContent('100%')
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({framing: 'character', view: {zoom: 1, x: 0, y: 0}}),
    )

    fireEvent.click(screen.getByRole('button', {name: /^ExSkill/}))
    expect(screen.queryByRole('button', {name: 'Fit whole scene'})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    fireEvent.click(screen.getByRole('button', {name: 'Fit whole scene'}))
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({framing: 'scene'}))
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({framing: 'character'}))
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

    rerender(
      <AwakenerDetailSprite awakener={makeTestAwakener({id: 2, ingameId: 'D03', name: 'tinct'})} />,
    )
    fireEvent.click(await screen.findByRole('button', {name: /^ExSkill/}))
    expect(screen.getByRole('button', {name: 'Skill effects'})).toHaveAttribute(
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
