import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {makeTestAwakener} from '@/features/database/internal/database-test-fixtures'

import {AwakenerDetailSprite} from './AwakenerDetailSprite'
import {createSpriteRenderer} from './runtime/create-sprite-renderer'
import {loadSpriteModel, loadSpriteSkin, type SpriteModelSource} from './sprite-assets'
import {
  DEFAULT_SPRITE_CLIP_OPTIONS,
  getSpriteClipDuration,
  getSpriteExportSceneKey,
  type SpriteExportState,
  type SpritePlayback,
  type SpriteRig,
  type SpriteScene,
} from './sprite-rig'
import {writeSpriteBackground, writeSpriteSceneOptions} from './sprite-scene-preferences'
import {clearSpriteViewerMemory, writeSpriteViewerMemory} from './sprite-viewer-memory'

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
    {name: 'Exalt', label: 'Rouse', duration: 2.2, hasEffects: false},
    {
      name: 'ExSkill',
      label: 'Exalt',
      duration: 6.43,
      hasEffects: true,
      sequence: {duration: 7.13, travelSupported: true},
    },
    {name: 'Idle_1', label: 'Idle 1', duration: 2, hasEffects: false},
    {name: 'PVPDefence', label: 'Traphase Defense', duration: 1.67, hasEffects: false},
  ],
  slots: ['hair_h', 'hair_f', 'skirt_c'],
}
const configure = vi.fn()
const dispose = vi.fn()
const exportSize = {width: 720, height: 480}
const snapshot = vi.fn(async () => new Blob(['png']))
const record = vi.fn(async () => new Blob(['loop']))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(loadSpriteSkin).mockReset()
  writeSpriteSceneOptions(DEFAULT_SPRITE_CLIP_OPTIONS)
  writeSpriteBackground(null)
  clearSpriteViewerMemory()
  vi.mocked(loadSpriteModel).mockImplementation(async (id) => (id === 'B01' ? spriteSource : null))
  vi.mocked(createSpriteRenderer).mockImplementation((_canvas, _source, events) => {
    let playback: SpritePlayback = {time: 0, duration: 0, isPlaying: false, speed: 1}
    let scene: SpriteScene | undefined
    let exportState: SpriteExportState | undefined
    const exportListeners = new Set<() => void>()
    function report(next: Partial<SpritePlayback>) {
      playback = {...playback, ...next}
      if (scene) {
        exportState = {
          recommendedSize: exportSize,
          sceneKey: getSpriteExportSceneKey(scene),
          pausedTime: playback.isPlaying ? null : playback.time,
          speed: playback.speed,
        }
        for (const listener of exportListeners) listener()
      }
      events.onPlayback(playback)
    }
    return {
      ready: Promise.resolve(rig),
      configure: (nextScene) => {
        scene = nextScene
        configure(nextScene)
        report({
          time: 0,
          duration: getSpriteClipDuration(nextScene.clip, nextScene.options),
          isPlaying: false,
        })
      },
      togglePlaying: vi.fn(() => {
        report({isPlaying: !playback.isPlaying})
      }),
      seek: vi.fn((time) => {
        report({time, isPlaying: false})
      }),
      setSpeed: vi.fn((speed) => {
        report({speed})
      }),
      getVisibleSlots: vi.fn(
        (name, fullSequence) =>
          new Set(
            name === 'ExSkill' || fullSequence ? ['hair_f', 'skirt_c'] : ['hair_h', 'hair_f'],
          ),
      ),
      readExportState: () => exportState,
      subscribeExportState: (listener) => {
        exportListeners.add(listener)
        return () => {
          exportListeners.delete(listener)
        }
      },
      snapshot: snapshot,
      record,
      canRecordWebm: true,
      dispose,
    }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AwakenerDetailSprite', () => {
  it('updates the background from the in-menu hex field and sliders', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    const trigger = await screen.findByLabelText('Background (Default)')
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', {name: 'Custom color'}))
    const hex = screen.getByRole('textbox', {name: 'Hex color'})
    const hue = screen.getByRole('slider', {name: 'Hue'})
    const saturation = screen.getByRole('slider', {name: 'Saturation'})
    const brightness = screen.getByRole('slider', {name: 'Brightness'})
    fireEvent.change(hex, {target: {value: '5D4289'}})
    expect(hue).toHaveValue('263')
    expect(saturation).toHaveValue('52')
    expect(brightness).toHaveValue('54')
    expect(screen.getByLabelText('Background (Custom)').closest('details')).toHaveAttribute('open')

    fireEvent.change(hue, {target: {value: '120'}})
    expect(hex).toHaveValue('#428942')
    fireEvent.change(saturation, {target: {value: '100'}})
    expect(hex).toHaveValue('#008900')
    fireEvent.change(brightness, {target: {value: '0'}})
    expect(hex).toHaveValue('#000000')
    fireEvent.change(hue, {target: {value: '240'}})
    fireEvent.change(brightness, {target: {value: '100'}})
    expect(hex).toHaveValue('#0000ff')
    fireEvent.change(hex, {target: {value: 'invalid'}})
    fireEvent.blur(hex)
    expect(hex).toHaveValue('#0000ff')

    fireEvent.click(screen.getByRole('button', {name: 'Back to presets'}))
    expect(screen.queryByRole('textbox', {name: 'Hex color'})).toBeNull()
    expect(screen.getByRole('button', {name: 'Green screen'})).toBeVisible()
  })

  it('keeps drawer Escape inside the sprite viewer and restores focus on dismissal', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      },
    )
    render(<AwakenerDetailSprite awakener={awakener} />)
    await screen.findByRole('button', {name: /^Idle 1/})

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

  it('shows actual output dimensions for presets below and above the native size', async () => {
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

    expect(await screen.findByRole('button', {name: /^Idle 1/})).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('button', {name: /^Traphase Defense/})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /Exalt.*Effects · Sequence/})).toBeVisible()
    expect(screen.getByRole('option', {name: 'Exalt (Effects, Sequence)'})).toHaveValue('ExSkill')
    expect(screen.getByRole('option', {name: 'Rouse'})).toHaveValue('Exalt')
    expect(screen.queryByRole('button', {name: 'Full sequence'})).toBeNull()
    expect(screen.queryByLabelText(/^Skin \(/)).toBeNull()
    expect(loadSpriteModel).toHaveBeenCalledWith('B01', expect.any(AbortSignal), undefined)
    unmount()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('switches form rigs and remembers the clip for each form', async () => {
    const godking = makeTestAwakener({id: 63, ingameId: 'O01EX01', name: 'Tulu: Godking'})
    const form = {key: 'theophany', name: 'Tulu: Theophany'}
    const base = {...spriteSource, ingameId: 'O01EX01'}
    const alternate = {
      ...base,
      model: {...base.model, binary: 'rigs/alternate/body.skel'},
    }
    vi.mocked(loadSpriteModel).mockImplementation(async (_id, _signal, formKey) => {
      if (formKey === form.key) return alternate
      return formKey ? null : base
    })

    const {rerender} = render(<AwakenerDetailSprite awakener={godking} />)
    fireEvent.click(await screen.findByRole('button', {name: /^Exalt/}))
    expect(screen.getByRole('img', {name: 'Tulu: Godking sprite, Exalt'})).toBeVisible()

    rerender(<AwakenerDetailSprite awakener={godking} form={form} />)
    expect(screen.queryByRole('img', {name: /^Tulu: Godking sprite/})).toBeNull()
    expect(await screen.findByRole('img', {name: 'Tulu: Theophany sprite, Idle 1'})).toBeVisible()
    expect(loadSpriteModel).toHaveBeenLastCalledWith('O01EX01', expect.any(AbortSignal), form.key)
    expect(createSpriteRenderer).toHaveBeenLastCalledWith(
      expect.any(HTMLCanvasElement),
      alternate,
      expect.any(Object),
    )
    expect(dispose).toHaveBeenCalledOnce()

    rerender(<AwakenerDetailSprite awakener={godking} />)
    expect(await screen.findByRole('img', {name: 'Tulu: Godking sprite, Exalt'})).toBeVisible()

    rerender(
      <AwakenerDetailSprite awakener={godking} form={{key: 'unmapped', name: 'Unmapped form'}} />,
    )
    expect(await screen.findByText('No sprite for Unmapped Form')).toBeVisible()
    expect(screen.queryByRole('img', {name: /sprite/i})).toBeNull()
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
    await screen.findByRole('button', {name: /^Idle 1/})

    const defaultCanvas = screen.getByRole('img', {name: 'Thais sprite, Idle 1'})
    fireEvent.click(picker)
    fireEvent.click(screen.getByRole('button', {name: 'Reviewed outfit'}))
    const retry = await screen.findByRole('button', {name: 'Retry'})
    expect(screen.getByText('Couldn’t load the Reviewed outfit skin')).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Use default skin'})).toBeInTheDocument()
    expect(picker).toHaveTextContent('Reviewed outfit')
    expect(picker).toHaveFocus()
    fireEvent.click(retry)
    expect(
      await screen.findByRole('img', {name: 'Thais · Reviewed outfit sprite, Idle 1'}),
    ).toBeVisible()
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
    const restoredCanvas = await screen.findByRole('img', {name: 'Thais sprite, Idle 1'})
    expect(restoredCanvas).toBeVisible()
    expect(restoredCanvas).not.toBe(defaultCanvas)
    expect(screen.getByLabelText('Skin (Default skin)')).toBe(picker)
    expect(loadSpriteSkin).toHaveBeenCalledTimes(2)
  })

  it('sends clip options to the renderer and shows its updated duration', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: /^Exalt/}))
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

    fireEvent.click(screen.getByRole('button', {name: /^Rouse/}))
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

    const stage = await screen.findByRole('group', {name: 'Sprite stage'})
    await screen.findByRole('button', {name: /^Idle 1/})
    fireEvent.click(screen.getByRole('button', {name: 'Zoom in'}))
    fireEvent.keyDown(stage, {key: 'ArrowRight'})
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

    fireEvent.click(screen.getByRole('button', {name: /^Exalt/}))
    expect(screen.queryByRole('button', {name: 'Fit whole scene'})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    fireEvent.click(screen.getByRole('button', {name: 'Fit whole scene'}))
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({framing: 'scene'}))
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({framing: 'character'}))
  })

  it('pans, zooms, resets, plays, and switches clips from the focused stage', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    await screen.findByRole('button', {name: /^Idle 1/})
    const stage = screen.getByRole('group', {name: 'Sprite stage'})
    expect(stage).toHaveAttribute('tabindex', '0')
    expect(stage).toHaveAccessibleDescription(/arrow keys to pan/)

    const outsideKeydown = vi.fn()
    window.addEventListener('keydown', outsideKeydown)
    try {
      fireEvent.keyDown(stage, {key: 'ArrowRight'})
      fireEvent.keyDown(stage, {key: 'ArrowUp', shiftKey: true})
      expect(outsideKeydown).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', outsideKeydown)
    }
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 40, y: -120}}),
    )
    fireEvent.keyDown(stage, {key: '+'})
    expect(screen.getByRole('button', {name: 'Reset view to 100%'})).toHaveTextContent('125%')
    fireEvent.keyDown(stage, {key: '0'})
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 0, y: 0}}),
    )

    const renderer = vi.mocked(createSpriteRenderer).mock.results.at(-1)?.value
    fireEvent.keyDown(stage, {key: ' '})
    expect(renderer?.togglePlaying).toHaveBeenCalledOnce()

    fireEvent.keyDown(stage, {key: ']'})
    expect(screen.getByRole('button', {name: /^Traphase Defense/})).toHaveAttribute(
      'aria-current',
      'true',
    )
    fireEvent.keyDown(stage, {key: ']'})
    expect(screen.getByRole('button', {name: /^Rouse/})).toHaveAttribute('aria-current', 'true')
    fireEvent.keyDown(stage, {key: '['})
    expect(screen.getByRole('button', {name: /^Traphase Defense/})).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('restores the clip, rail view, and skin after leaving and reopening the tab', async () => {
    const skin = {label: 'Reviewed outfit', manifest: 'skins/B01/B01S01/manifest.json'}
    vi.mocked(loadSpriteModel).mockResolvedValue({...spriteSource, skins: {B01S01: skin}})
    vi.mocked(loadSpriteSkin).mockResolvedValue(spriteSource)
    const first = render(<AwakenerDetailSprite awakener={awakener} />)
    fireEvent.click(await first.findByRole('button', {name: /^Rouse/}))
    fireEvent.click(first.getByLabelText('Skin (Default skin)'))
    fireEvent.click(first.getByRole('button', {name: 'Reviewed outfit'}))
    fireEvent.click(await first.findByRole('button', {name: /^Rouse/}))
    fireEvent.click(first.getByRole('button', {name: /^Tools$/, pressed: false}))
    first.unmount()

    render(<AwakenerDetailSprite awakener={awakener} />)
    expect(await screen.findByLabelText('Skin (Reviewed outfit)')).toBeInTheDocument()
    expect(await screen.findByRole('button', {name: /^Rouse/})).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('button', {name: /^Tools$/, pressed: true})).toBeInTheDocument()
  })

  it('keeps the remembered clip when retrying a failed skin on reopen', async () => {
    const skin = {label: 'Reviewed outfit', manifest: 'skins/B01/B01S01/manifest.json'}
    vi.mocked(loadSpriteModel).mockResolvedValue({...spriteSource, skins: {B01S01: skin}})
    vi.mocked(loadSpriteSkin)
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValue(spriteSource)
    writeSpriteViewerMemory(awakener.id, {skinId: 'B01S01', clipName: 'Exalt'})

    render(<AwakenerDetailSprite awakener={awakener} />)
    fireEvent.click(await screen.findByRole('button', {name: 'Retry'}))
    expect(await screen.findByRole('button', {name: /^Rouse/})).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('ignores wheel events over the toolbar while keeping wheel zoom on the focused stage', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    await screen.findByRole('button', {name: /^Idle 1/})
    const stage = screen.getByRole('group', {name: 'Sprite stage'})
    const background = screen.getByLabelText('Background (Default)')

    background.focus()
    expect(fireEvent.wheel(background, {deltaY: -120})).toBe(true)
    expect(screen.getByRole('button', {name: 'Reset view to 100%'})).toHaveTextContent('100%')
    stage.focus()
    expect(fireEvent.wheel(stage, {deltaY: -120})).toBe(false)
    expect(screen.getByRole('button', {name: 'Reset view to 100%'})).toHaveTextContent('120%')
  })

  it('toggles one-finger panning at fit and clears Move when resetting the view', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    await waitFor(() => {
      expect(configure).toHaveBeenLastCalledWith(
        expect.objectContaining({view: {zoom: 1, x: 0, y: 0}}),
      )
    })
    const stage = screen.getByRole('group', {name: 'Sprite stage'})
    const move = screen.getByRole('button', {name: 'Move'})
    const reset = screen.getByRole('button', {name: 'Reset view to 100%'})
    const touches = (clientX: number, clientY: number) => [
      {identifier: 1, target: stage, clientX, clientY},
    ]

    fireEvent.touchStart(stage, {touches: touches(50, 50)})
    expect(fireEvent.touchMove(stage, {touches: touches(70, 80)})).toBe(true)
    fireEvent.touchEnd(stage, {touches: []})
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 0, y: 0}}),
    )

    fireEvent.click(move)
    expect(move).toHaveAttribute('aria-pressed', 'true')
    expect(stage).toHaveAttribute('data-touch-pan')
    fireEvent.touchStart(stage, {touches: touches(50, 50)})
    expect(fireEvent.touchMove(stage, {touches: touches(70, 80)})).toBe(false)
    fireEvent.touchEnd(stage, {touches: []})
    await waitFor(() => {
      expect(configure).toHaveBeenLastCalledWith(
        expect.objectContaining({view: {zoom: 1, x: 20, y: 30}}),
      )
    })

    fireEvent.click(move)
    expect(stage).not.toHaveAttribute('data-touch-pan')
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 20, y: 30}}),
    )
    fireEvent.click(move)
    fireEvent.click(reset)
    expect(move).toHaveAttribute('aria-pressed', 'false')
    expect(configure).toHaveBeenLastCalledWith(
      expect.objectContaining({view: {zoom: 1, x: 0, y: 0}}),
    )

    fireEvent.click(screen.getByRole('button', {name: 'Zoom in'}))
    expect(stage).toHaveAttribute('data-touch-pan')
    expect(move).toHaveAttribute('hidden')
  })

  it('offers Save again for matching export settings, framing, and paused poses', async () => {
    const urlDescriptors = Object.getOwnPropertyDescriptors(URL)
    URL.createObjectURL = () => 'blob:sprite'
    URL.revokeObjectURL = () => undefined
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    try {
      render(<AwakenerDetailSprite awakener={awakener} />)
      const rail = within(await screen.findByRole('complementary', {name: 'Sprite options'}))
      fireEvent.click(rail.getByRole('button', {name: /^Tools$/}))
      fireEvent.click(rail.getByRole('button', {name: 'Download PNG'}))

      const again = await rail.findByRole('link', {name: 'Save again'})
      expect(click).toHaveBeenCalledOnce()
      expect(again).toHaveAttribute('download', 'Thais-Idle_1.png')
      expect(rail.getByText(/PNG downloaded · 720 × 480 px/)).toBeInTheDocument()

      const transparent = rail.getByRole('checkbox', {name: 'Transparent background'})
      fireEvent.click(transparent)
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
      fireEvent.click(transparent)
      expect(rail.getByRole('link', {name: 'Save again'})).toBeInTheDocument()

      const time = screen.getByRole('slider', {name: 'Animation time'})
      fireEvent.change(time, {target: {value: '1'}})
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
      fireEvent.change(time, {target: {value: '0'}})
      expect(rail.getByRole('link', {name: 'Save again'})).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', {name: 'Play animation'}))
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
      fireEvent.click(screen.getByRole('button', {name: 'Pause animation'}))
      expect(rail.getByRole('link', {name: 'Save again'})).toBeInTheDocument()

      fireEvent.click(rail.getByRole('button', {name: /^Rouse/}))
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
      fireEvent.click(rail.getByRole('button', {name: /^Idle 1/}))
      expect(rail.getByRole('link', {name: 'Save again'})).toBeInTheDocument()

      fireEvent.change(rail.getByRole('combobox', {name: 'Long edge'}), {target: {value: '256'}})
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()

      fireEvent.click(rail.getByRole('button', {name: /^Exalt/}))
      fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
      fireEvent.click(rail.getByRole('button', {name: 'Download PNG'}))
      expect(await rail.findByRole('link', {name: 'Save again'})).toHaveAttribute(
        'download',
        'Thais-ExSkill.png',
      )
      fireEvent.click(screen.getByRole('button', {name: 'Fit whole scene'}))
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
    } finally {
      click.mockRestore()
      for (const key of ['createObjectURL', 'revokeObjectURL'] as const) {
        if (Object.hasOwn(urlDescriptors, key)) {
          Object.defineProperty(URL, key, urlDescriptors[key])
        } else {
          Reflect.deleteProperty(URL, key)
        }
      }
    }
  })

  it('uses the selected loop speed and only offers to save again at that speed', async () => {
    const urlDescriptors = Object.getOwnPropertyDescriptors(URL)
    URL.createObjectURL = () => 'blob:sprite'
    URL.revokeObjectURL = () => undefined
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    try {
      render(<AwakenerDetailSprite awakener={awakener} />)
      const rail = within(await screen.findByRole('complementary', {name: 'Sprite options'}))
      fireEvent.click(rail.getByRole('button', {name: 'Tools'}))
      fireEvent.change(rail.getByRole('combobox', {name: /Format/}), {target: {value: 'apng'}})
      const speed = screen.getByRole('combobox', {name: /Playback speed/})
      fireEvent.change(speed, {target: {value: '0.5'}})
      expect(rail.getByText(/playback speed \(0.5×\)/)).toBeVisible()
      fireEvent.click(rail.getByRole('button', {name: 'Download APNG'}))
      await rail.findByRole('link', {name: 'Save again'})
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({speed: 0.5}),
        expect.any(AbortSignal),
      )

      fireEvent.change(speed, {target: {value: '2'}})
      expect(rail.queryByRole('link', {name: 'Save again'})).toBeNull()
    } finally {
      click.mockRestore()
      for (const key of ['createObjectURL', 'revokeObjectURL'] as const) {
        if (Object.hasOwn(urlDescriptors, key)) {
          Object.defineProperty(URL, key, urlDescriptors[key])
        } else {
          Reflect.deleteProperty(URL, key)
        }
      }
    }
  })

  it('lists parts used by the selected clip first and keeps dimmed parts selectable', async () => {
    render(<AwakenerDetailSprite awakener={awakener} />)
    const rail = within(await screen.findByRole('complementary', {name: 'Sprite options'}))
    fireEvent.click(rail.getByRole('button', {name: 'Tools'}))
    fireEvent.click(rail.getByRole('button', {name: 'Parts'}))
    const parts = within(rail.getByRole('region', {name: 'Parts'}))
    const unused = parts.getByRole('checkbox', {name: 'skirt_c'})
    expect(unused.closest('li')).toHaveAttribute('data-unused')
    expect(parts.getAllByRole('listitem').map((slot) => slot.textContent)).toEqual([
      'hair_f',
      'hair_h',
      'skirt_c',
    ])
    fireEvent.click(unused)
    expect(unused).not.toBeChecked()

    fireEvent.change(screen.getByRole('combobox', {name: 'Animation'}), {
      target: {value: 'ExSkill'},
    })
    expect(unused.closest('li')).not.toHaveAttribute('data-unused')
    expect(unused).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    expect(unused.closest('li')).not.toHaveAttribute('data-unused')
  })

  it('keeps scene choices when opening a different awakener', async () => {
    vi.mocked(loadSpriteModel).mockResolvedValue(spriteSource)
    const {rerender} = render(<AwakenerDetailSprite awakener={awakener} />)
    fireEvent.click(await screen.findByRole('button', {name: /^Exalt/}))
    fireEvent.click(screen.getByRole('button', {name: 'Skill effects'}))
    fireEvent.click(screen.getByLabelText('Background (Default)'))
    fireEvent.click(screen.getByRole('button', {name: 'Green screen'}))

    rerender(
      <AwakenerDetailSprite awakener={makeTestAwakener({id: 2, ingameId: 'D03', name: 'tinct'})} />,
    )
    fireEvent.click(await screen.findByRole('button', {name: /^Exalt/}))
    expect(screen.getByRole('button', {name: 'Skill effects'})).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('Background (Green screen)')).toBeVisible()
  })

  it('shows an empty state without loading the runtime for an unmapped awakener', async () => {
    render(
      <AwakenerDetailSprite
        awakener={makeTestAwakener({id: 2, ingameId: 'C20', name: 'vivian'})}
      />,
    )

    expect(await screen.findByText('No sprite for Vivian')).toBeInTheDocument()
    expect(createSpriteRenderer).not.toHaveBeenCalled()
  })

  it('allows retry after an asset fetch failure', async () => {
    vi.mocked(loadSpriteModel).mockRejectedValueOnce(new Error('Unavailable'))
    render(<AwakenerDetailSprite awakener={awakener} />)

    fireEvent.click(await screen.findByRole('button', {name: 'Retry'}))
    await waitFor(() => {
      expect(createSpriteRenderer).toHaveBeenCalledOnce()
    })
    expect(await screen.findByRole('button', {name: /^Idle 1/})).toBeInTheDocument()
  })
})
