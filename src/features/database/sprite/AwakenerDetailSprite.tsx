import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent,
} from 'react'

import {
  FaChevronDown,
  FaCompress,
  FaExpand,
  FaLayerGroup,
  FaMinus,
  FaPause,
  FaPlay,
  FaPlus,
} from 'react-icons/fa6'

import type {Awakener} from '@/domain/awakeners'
import {formatAwakenerNameForUi} from '@/domain/name-format'
import {getRealmAccent} from '@/domain/realms'

import {loadSpriteModel, type SpriteModelSource} from './sprite-assets'
import {
  DEFAULT_SPRITE_CLIP_OPTIONS,
  formatSpriteSeconds,
  getSpriteClipDuration,
  type SpriteClip,
  type SpriteClipOptions,
  type SpriteRig,
  type SpriteRenderer,
  type SpritePlayback,
  type SpriteEffectsStatus,
} from './sprite-rig'

import '@/features/database/detail/DetailIndexedReader.css'
import './AwakenerDetailSprite.css'
import {useSpriteExport} from './useSpriteExport'

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const
const MIN_ZOOM = 0.5
const MAX_ZOOM = 8
const BACKGROUNDS = [
  {label: 'Default', value: null},
  {label: 'Slate', value: '#30343b'},
  {label: 'Black', value: '#000000'},
  {label: 'Green', value: '#00b140'},
] as const
const EXPORT_SIZES = [
  {label: 'Current canvas', value: '0'},
  {label: '512px long edge', value: '512'},
  {label: '1024px long edge', value: '1024'},
] as const
const PRESSED_CONTROL_CLASS = 'ui-compact-control ui-compact-control--pressed'

type RailMode = 'animations' | 'tools'
type ClipOptionKey = keyof SpriteClipOptions

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

function clipHasSceneExtras(clip: SpriteClip): boolean {
  return clip.hasEffects || clip.hasCamera || clip.sequence !== undefined
}

export function AwakenerDetailSprite({awakener}: {awakener: Awakener}) {
  return <SpriteLoader awakener={awakener} key={awakener.id} />
}

type SpriteLoadState =
  | {status: 'loading' | 'missing' | 'error'}
  | {status: 'ready'; source: SpriteModelSource}

function SpriteLoader({awakener}: {awakener: Awakener}) {
  const [state, setState] = useState<SpriteLoadState>({status: 'loading'})
  const [attempt, setAttempt] = useState(0)
  const displayName = formatAwakenerNameForUi(awakener.name)
  const {ingameId, unreleased} = awakener

  useEffect(() => {
    if (!ingameId || unreleased) return
    const controller = new AbortController()
    void loadSpriteModel(ingameId, controller.signal)
      .then((source) => {
        if (controller.signal.aborted) return
        setState(source ? {status: 'ready', source} : {status: 'missing'})
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({status: 'error'})
      })
    return () => {
      controller.abort()
    }
  }, [attempt, ingameId, unreleased])

  if (!ingameId || unreleased || state.status === 'missing') {
    return <div className='sprite-empty'>No sprite is available for {displayName} yet.</div>
  }
  if (state.status === 'error') {
    return (
      <div className='sprite-empty sprite-load-error'>
        <p role='status'>Couldn’t load the sprite for {displayName}.</p>
        <button
          className={PRESSED_CONTROL_CLASS}
          onClick={() => {
            setState({status: 'loading'})
            setAttempt((current) => current + 1)
          }}
          type='button'
        >
          Retry
        </button>
      </div>
    )
  }
  if (state.status !== 'ready') {
    return (
      <div className='sprite-empty' role='status'>
        Loading sprite…
      </div>
    )
  }

  return (
    <SpriteViewer
      displayName={displayName}
      onError={() => {
        setState({status: 'error'})
      }}
      realmAccent={getRealmAccent(awakener.realm)}
      source={state.source}
    />
  )
}

interface SpriteSession {
  renderer: SpriteRenderer
  rig: SpriteRig
}

interface SpriteViewerProps {
  displayName: string
  onError: () => void
  realmAccent: string
  source: SpriteModelSource
}

function SpriteViewer({displayName, onError, realmAccent, source}: SpriteViewerProps) {
  const [session, setSession] = useState<SpriteSession>()
  const [clipName, setClipName] = useState<string>()
  const [battleSlots, setBattleSlots] = useState<Record<string, string>>({})
  const [options, setOptions] = useState(DEFAULT_SPRITE_CLIP_OPTIONS)
  const [background, setBackground] = useState<string | null>(null)
  const [hiddenSlots, setHiddenSlots] = useState<ReadonlySet<string>>(() => new Set())
  const [railMode, setRailMode] = useState<RailMode>('animations')
  const [areToolsExpanded, setAreToolsExpanded] = useState(false)
  const toolsId = useId()
  const rig = session?.rig
  const clip = rig?.clips.find((candidate) => candidate.name === (clipName ?? rig.initialAnimation))
  const battleSlot = clip ? battleSlots[clip.name] : undefined

  function toggleOption(key: ClipOptionKey) {
    setOptions((previous) => ({...previous, [key]: !previous[key]}))
  }

  return (
    <div className='sprite-viewer' data-detail-result-navigation-boundary=''>
      <div className='sprite-viewer-layout ui-scrollbar'>
        <SpritePlayer
          areToolsExpanded={areToolsExpanded}
          background={background}
          battleSlot={battleSlot}
          clip={clip}
          displayName={displayName}
          hiddenSlots={hiddenSlots}
          onError={onError}
          onReady={setSession}
          onSelectClip={setClipName}
          onToggleTools={() => {
            setAreToolsExpanded((previous) => !previous)
          }}
          onToggleOption={toggleOption}
          options={options}
          realmAccent={realmAccent}
          session={session}
          source={source}
          toolsId={toolsId}
        />
        {rig && clip ? (
          <aside
            aria-label='Sprite options'
            className='sprite-rail'
            data-expanded={areToolsExpanded || undefined}
          >
            <div aria-label='Options view' className='sprite-rail-switch' role='group'>
              {(['animations', 'tools'] as const).map((mode) => (
                <button
                  aria-pressed={railMode === mode}
                  className={`${PRESSED_CONTROL_CLASS} ui-compact-control--dense`}
                  key={mode}
                  onClick={() => {
                    setRailMode(mode)
                  }}
                  type='button'
                >
                  {mode === 'animations' ? 'Animations' : 'Tools'}
                </button>
              ))}
            </div>
            <div
              className='sprite-rail-panel ui-scrollbar'
              data-active={railMode === 'animations' || undefined}
              data-panel='animations'
            >
              <p className='sprite-label sprite-rail-heading'>{rig.clips.length} animations</p>
              <ul>
                {rig.clips.map((entry) => (
                  <li key={entry.name}>
                    <button
                      aria-current={entry.name === clip.name ? 'true' : undefined}
                      className='detail-reader-index-entry sprite-clip-entry'
                      onClick={() => {
                        setClipName(entry.name)
                      }}
                      type='button'
                    >
                      <span className='sprite-clip-name'>{entry.name}</span>
                      {clipHasSceneExtras(entry) ? (
                        <>
                          <FaLayerGroup aria-hidden='true' className='sprite-clip-extras' />
                          <span className='sr-only'>, has scene extras</span>
                        </>
                      ) : null}
                      <span className='sprite-clip-duration'>
                        {formatSpriteSeconds(entry.duration)}s
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div
              className='sprite-rail-panel ui-scrollbar'
              data-active={railMode === 'tools' || undefined}
              data-panel='tools'
              id={toolsId}
            >
              <SpriteTools
                background={background}
                battleSlot={battleSlot ?? source.model.effects[clip.name]?.defaultBattleSlot ?? '1'}
                clip={clip}
                displayName={displayName}
                hiddenSlots={hiddenSlots}
                onBackgroundChange={setBackground}
                onBattleSlotChange={(nextSlot) => {
                  setBattleSlots((previous) => ({...previous, [clip.name]: nextSlot}))
                }}
                onHiddenSlotsChange={setHiddenSlots}
                onToggleOption={toggleOption}
                options={options}
                renderer={session.renderer}
                rig={rig}
              />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  )
}

interface SpritePlayerProps {
  areToolsExpanded: boolean
  background: string | null
  battleSlot: string | undefined
  clip: SpriteClip | undefined
  displayName: string
  hiddenSlots: ReadonlySet<string>
  onError: () => void
  onReady: (session: SpriteSession) => void
  onSelectClip: (name: string) => void
  onToggleOption: (key: ClipOptionKey) => void
  onToggleTools: () => void
  options: SpriteClipOptions
  realmAccent: string
  session: SpriteSession | undefined
  source: SpriteModelSource
  toolsId: string
}

function SpritePlayer({
  areToolsExpanded,
  background,
  battleSlot,
  clip,
  displayName,
  hiddenSlots,
  onError,
  onReady,
  onSelectClip,
  onToggleOption,
  onToggleTools,
  options,
  realmAccent,
  session,
  source,
  toolsId,
}: SpritePlayerProps) {
  const mainRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{pointerId: number; x: number; y: number} | null>(null)
  const [view, setView] = useState({zoom: 1, x: 0, y: 0})
  const [isFullscreen, setIsFullscreen] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [clock, setClock] = useState<SpritePlayback>({
    time: 0,
    duration: 0,
    isPlaying: false,
    speed: 1,
  })
  const [effectsStatus, setEffectsStatus] = useState<SpriteEffectsStatus>('idle')
  const renderer = session?.renderer
  const reportError = useEffectEvent(onError)
  const clipSelectId = useId()
  const speedSelectId = useId()
  const duration = clock.duration

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    let active = true
    let runtime: SpriteRenderer | undefined
    function failLoad() {
      if (active) reportError()
    }
    void import('./runtime/create-sprite-renderer')
      .then(({createSpriteRenderer}) => {
        if (!active) return
        runtime = createSpriteRenderer(canvas, source, {
          onPlayback: setClock,
          onEffectsStatus: setEffectsStatus,
          onError: failLoad,
        })
        return runtime.ready
      })
      .then((rig) => {
        if (active && rig && runtime) onReady({rig, renderer: runtime})
      })
      .catch(failLoad)
    return () => {
      active = false
      runtime?.dispose()
    }
  }, [onReady, source])

  useEffect(() => {
    if (renderer && clip) renderer.configure({clip, options, battleSlot, hiddenSlots, view})
  }, [battleSlot, clip, hiddenSlots, options, renderer, view])
  const canFullscreen = document.fullscreenEnabled
  const isFitted = view.zoom === 1 && view.x === 0 && view.y === 0

  const zoomWithWheel = useEffectEvent((event: WheelEvent, stage: HTMLDivElement) => {
    if (!renderer || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (getComputedStyle(stage).getPropertyValue('--sprite-wheel-zoom').trim() !== 'enabled') {
      return
    }

    const deltaMode = event.deltaMode
    const deltaY = event.deltaY
    if (deltaY === 0 || Math.abs(event.deltaX) > Math.abs(deltaY)) return
    if (deltaY < 0 ? view.zoom >= MAX_ZOOM : view.zoom <= MIN_ZOOM) return

    event.preventDefault()
    const bounds = canvasRef.current?.getBoundingClientRect() ?? stage.getBoundingClientRect()
    const deltaUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
    const delta = deltaY * (deltaMode === WheelEvent.DOM_DELTA_PAGE ? bounds.height : deltaUnit)
    const multiplier = Math.exp(-delta * 0.0015)
    const cursorX = event.clientX - (bounds.left + bounds.width / 2)
    const cursorY = event.clientY - (bounds.top + bounds.height / 2)
    setView((previous) => {
      const zoom = clampZoom(previous.zoom * multiplier)
      const ratio = zoom / previous.zoom
      return {
        zoom,
        x: cursorX - (cursorX - previous.x) * ratio,
        y: cursorY - (cursorY - previous.y) * ratio,
      }
    })
  })

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return undefined
    // A native listener can prevent scrolling when the stage consumes the gesture.
    const handleWheel = (event: WheelEvent) => {
      zoomWithWheel(event, stage)
    }
    stage.addEventListener('wheel', handleWheel, {passive: false})
    return () => {
      stage.removeEventListener('wheel', handleWheel)
    }
  }, [])

  useEffect(() => {
    function syncFullscreen() {
      setIsFullscreen(document.fullscreenElement === mainRef.current)
    }
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
    }
  }, [])

  function startPan(event: PointerEvent<HTMLDivElement>) {
    const isControl = event.target instanceof Element && event.target.closest('button')
    // A one-finger drag on an unzoomed sprite must keep scrolling the tab on phones.
    if (
      !renderer ||
      event.button !== 0 ||
      !event.isPrimary ||
      isControl ||
      (event.pointerType === 'touch' && view.zoom <= 1)
    ) {
      return
    }
    dragRef.current = {pointerId: event.pointerId, x: event.clientX, y: event.clientY}
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (drag?.pointerId !== event.pointerId) {
      return
    }
    const deltaX = event.clientX - drag.x
    const deltaY = event.clientY - drag.y
    dragRef.current = {pointerId: event.pointerId, x: event.clientX, y: event.clientY}
    setView((previous) => ({...previous, x: previous.x + deltaX, y: previous.y + deltaY}))
  }

  function endPan(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null
    }
  }

  function toggleFullscreen() {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : mainRef.current?.requestFullscreen()
    void action?.catch(() => {
      setIsFullscreen(document.fullscreenElement === mainRef.current)
    })
  }

  const stageStyle = {
    '--sprite-realm': realmAccent,
    ...(background ? {'--sprite-stage-bg': background} : {}),
  } as CSSProperties

  return (
    <div className='sprite-main' ref={mainRef}>
      <div className='sprite-player-view'>
        <div
          className='sprite-stage'
          data-custom-background={background ? '' : undefined}
          data-zoomed={view.zoom > 1 || undefined}
          onLostPointerCapture={endPan}
          onPointerCancel={endPan}
          onPointerDown={startPan}
          onPointerMove={pan}
          onPointerUp={endPan}
          ref={stageRef}
          style={stageStyle}
        >
          <canvas
            aria-label={`${displayName} sprite`}
            className='sprite-stage-figure'
            ref={canvasRef}
            role='img'
          />
          {clip ? (
            <p className='sprite-stage-clip'>{clip.name}</p>
          ) : (
            <p className='sprite-preview-unavailable' role='status'>
              Loading sprite…
            </p>
          )}
          <div className='sprite-stage-tools'>
            <button
              aria-label='Zoom out'
              className='sprite-stage-button'
              disabled={!renderer || view.zoom <= MIN_ZOOM}
              onClick={() => {
                setView((previous) => ({...previous, zoom: clampZoom(previous.zoom / 1.25)}))
              }}
              type='button'
            >
              <FaMinus aria-hidden='true' />
            </button>
            <output className='sprite-stage-zoom'>{Math.round(view.zoom * 100)}%</output>
            <button
              aria-label='Zoom in'
              className='sprite-stage-button'
              disabled={!renderer || view.zoom >= MAX_ZOOM}
              onClick={() => {
                setView((previous) => ({...previous, zoom: clampZoom(previous.zoom * 1.25)}))
              }}
              type='button'
            >
              <FaPlus aria-hidden='true' />
            </button>
            <button
              className='sprite-stage-button sprite-stage-button--text'
              disabled={isFitted}
              onClick={() => {
                setView({zoom: 1, x: 0, y: 0})
              }}
              type='button'
            >
              Fit
            </button>
            {canFullscreen ? (
              <button
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className='sprite-stage-button'
                onClick={toggleFullscreen}
                type='button'
              >
                {isFullscreen ? <FaCompress aria-hidden='true' /> : <FaExpand aria-hidden='true' />}
              </button>
            ) : null}
          </div>
          {effectsStatus === 'loading' || effectsStatus === 'error' ? (
            <p className='sprite-stage-notice' role='status'>
              {effectsStatus === 'loading'
                ? 'Loading skill effects…'
                : 'Couldn’t load skill effects.'}
            </p>
          ) : null}
        </div>
        {clip && clipHasSceneExtras(clip) ? (
          <div
            aria-label={`${clip.name} scene options`}
            className='sprite-clip-options'
            role='group'
          >
            {clip.hasEffects ? (
              <ClipOptionToggle
                label='Skill effects'
                onToggle={onToggleOption}
                optionKey='effects'
                options={options}
              />
            ) : null}
            {clip.sequence ? (
              <ClipOptionToggle
                label='Full sequence'
                onToggle={onToggleOption}
                optionKey='sequence'
                options={options}
              />
            ) : null}
            {clip.hasCamera ? (
              <ClipOptionToggle
                label='Battle camera'
                onToggle={onToggleOption}
                optionKey='camera'
                options={options}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      <div className='sprite-transport'>
        <button
          aria-label={clock.isPlaying ? 'Pause animation' : 'Play animation'}
          className={`${PRESSED_CONTROL_CLASS} sprite-play`}
          disabled={!renderer || !duration}
          onClick={renderer?.togglePlaying}
          type='button'
        >
          {clock.isPlaying ? <FaPause aria-hidden='true' /> : <FaPlay aria-hidden='true' />}
        </button>
        <input
          aria-label='Animation time'
          aria-valuetext={`${formatSpriteSeconds(clock.time)} of ${formatSpriteSeconds(duration)} seconds`}
          className='sprite-scrubber'
          disabled={!renderer || !duration}
          max={duration || 1}
          min={0}
          onChange={(event) => {
            renderer?.seek(Number(event.target.value))
          }}
          step={0.01}
          style={
            {
              '--sprite-progress': `${String(duration ? (clock.time / duration) * 100 : 0)}%`,
            } as CSSProperties
          }
          type='range'
          value={clock.time}
        />
        <span className='sprite-clock'>
          {formatSpriteSeconds(clock.time)} / {formatSpriteSeconds(duration)} s
        </span>
        <label className='sr-only' htmlFor={speedSelectId}>
          Playback speed
        </label>
        <SpriteSelect
          disabled={!renderer}
          id={speedSelectId}
          onChange={(event) => {
            renderer?.setSpeed(Number(event.target.value))
          }}
          value={clock.speed}
          wrapperClassName='sprite-speed'
        >
          {SPEEDS.map((speed) => (
            <option key={speed} value={speed}>
              {speed}×
            </option>
          ))}
        </SpriteSelect>
      </div>

      <div className='sprite-clip-picker'>
        <label className='sr-only' htmlFor={clipSelectId}>
          Animation
        </label>
        <SpriteSelect
          disabled={!clip}
          id={clipSelectId}
          onChange={(event) => {
            onSelectClip(event.target.value)
          }}
          value={clip?.name ?? ''}
        >
          {session?.rig.clips.map((entry) => (
            <option key={entry.name} value={entry.name}>
              {entry.name}
            </option>
          ))}
        </SpriteSelect>
        <button
          aria-controls={toolsId}
          aria-expanded={areToolsExpanded}
          className={`${PRESSED_CONTROL_CLASS} sprite-tools-disclosure`}
          disabled={!renderer}
          onClick={onToggleTools}
          type='button'
        >
          Tools <FaChevronDown aria-hidden='true' className='sprite-chevron' />
        </button>
      </div>
    </div>
  )
}

function SpriteSelect({
  wrapperClassName,
  ...props
}: ComponentProps<'select'> & {wrapperClassName?: string}) {
  return (
    <span
      className={wrapperClassName ? `sprite-select-wrap ${wrapperClassName}` : 'sprite-select-wrap'}
    >
      <select {...props} className='ui-compact-control ui-compact-control--field sprite-select' />
      <FaChevronDown aria-hidden='true' className='sprite-chevron' />
    </span>
  )
}

interface ClipOptionToggleProps {
  label: string
  onToggle: (key: ClipOptionKey) => void
  optionKey: ClipOptionKey
  options: SpriteClipOptions
}

function ClipOptionToggle({label, onToggle, optionKey, options}: ClipOptionToggleProps) {
  return (
    <button
      aria-pressed={options[optionKey]}
      className={`${PRESSED_CONTROL_CLASS} sprite-option`}
      onClick={() => {
        onToggle(optionKey)
      }}
      type='button'
    >
      {label}
    </button>
  )
}

interface SpriteToolsProps {
  background: string | null
  battleSlot: string
  displayName: string
  clip: SpriteClip
  hiddenSlots: ReadonlySet<string>
  onBattleSlotChange: (slot: string) => void
  onBackgroundChange: (background: string | null) => void
  onHiddenSlotsChange: (hiddenSlots: ReadonlySet<string>) => void
  onToggleOption: (key: ClipOptionKey) => void
  options: SpriteClipOptions
  renderer: SpriteRenderer
  rig: SpriteRig
}

function SpriteTools({
  background,
  battleSlot,
  clip,
  displayName,
  hiddenSlots,
  onBackgroundChange,
  onBattleSlotChange,
  onHiddenSlotsChange,
  onToggleOption,
  options,
  renderer,
  rig,
}: SpriteToolsProps) {
  const [slotFilter, setSlotFilter] = useState('')
  const [exportSize, setExportSize] = useState<string>(EXPORT_SIZES[0].value)
  const [isExportTransparent, setIsExportTransparent] = useState(false)
  const exports = useSpriteExport(renderer, `${displayName}-${clip.name}`)
  const idPrefix = useId()

  function exportSprite(format: 'png' | 'webm') {
    const stageBackground =
      background ??
      getComputedStyle(document.documentElement).getPropertyValue('--ui-art-well').trim()
    void exports.run(format, {
      longEdge: Number(exportSize),
      background: format === 'png' && isExportTransparent ? null : stageBackground || '#0a0a10',
    })
  }
  const normalizedFilter = slotFilter.trim().toLowerCase()
  const visibleSlots = normalizedFilter
    ? rig.slots.filter((slot) => slot.toLowerCase().includes(normalizedFilter))
    : rig.slots

  function setSlotHidden(slot: string, isHidden: boolean) {
    const next = new Set(hiddenSlots)
    if (isHidden) {
      next.add(slot)
    } else {
      next.delete(slot)
    }
    onHiddenSlotsChange(next)
  }

  return (
    <div className='sprite-tools'>
      <section aria-labelledby={`${idPrefix}-scene`}>
        <h4 className='sprite-label sprite-tools-heading' id={`${idPrefix}-scene`}>
          Scene
        </h4>
        <div aria-label='Background' className='sprite-backgrounds' role='group'>
          {BACKGROUNDS.map((entry) => (
            <button
              aria-label={`${entry.label} background`}
              aria-pressed={background === entry.value}
              className='sprite-swatch'
              key={entry.label}
              onClick={() => {
                onBackgroundChange(entry.value)
              }}
              style={entry.value ? {background: entry.value} : undefined}
              title={entry.label}
              type='button'
            />
          ))}
          <label className='sprite-swatch sprite-swatch--custom' title='Custom background'>
            <span className='sr-only'>Custom background</span>
            <input
              onChange={(event) => {
                onBackgroundChange(event.target.value)
              }}
              type='color'
              value={background ?? '#30343b'}
            />
          </label>
        </div>
        {options.effects && clip.battleSlots?.length ? (
          <label className='sprite-field'>
            <span>Battle position</span>
            <SpriteSelect
              onChange={(event) => {
                onBattleSlotChange(event.target.value)
              }}
              value={battleSlot}
            >
              {clip.battleSlots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.label}
                </option>
              ))}
            </SpriteSelect>
          </label>
        ) : null}
        {clip.sequence?.travelSupported ? (
          <label className='sprite-check'>
            <input
              checked={options.sequence && options.travel}
              disabled={!options.sequence}
              onChange={() => {
                onToggleOption('travel')
              }}
              type='checkbox'
            />
            <span>
              Preview travel <span className='sprite-muted'>(illustrative)</span>
            </span>
          </label>
        ) : null}
      </section>

      <section aria-labelledby={`${idPrefix}-parts`}>
        <h4 className='sprite-label sprite-tools-heading' id={`${idPrefix}-parts`}>
          Body parts
        </h4>
        <input
          aria-label='Filter slot names'
          className='ui-compact-control ui-compact-control--field sprite-filter'
          onChange={(event) => {
            setSlotFilter(event.target.value)
          }}
          placeholder='Filter slot names'
          type='search'
          value={slotFilter}
        />
        <div className='sprite-slot-actions'>
          <button
            className='ui-compact-control ui-compact-control--pressed ui-compact-control--dense'
            disabled={hiddenSlots.size === 0}
            onClick={() => {
              onHiddenSlotsChange(new Set())
            }}
            type='button'
          >
            Show all
          </button>
          <button
            className='ui-compact-control ui-compact-control--pressed ui-compact-control--dense'
            disabled={hiddenSlots.size === rig.slots.length}
            onClick={() => {
              onHiddenSlotsChange(new Set(rig.slots))
            }}
            type='button'
          >
            Hide all
          </button>
          <output className='sprite-muted'>{hiddenSlots.size} hidden</output>
        </div>
        {visibleSlots.length > 0 ? (
          <ul className='sprite-slot-list ui-scrollbar'>
            {visibleSlots.map((slot) => (
              <li key={slot}>
                <label className='sprite-check'>
                  <input
                    checked={!hiddenSlots.has(slot)}
                    onChange={(event) => {
                      setSlotHidden(slot, !event.target.checked)
                    }}
                    type='checkbox'
                  />
                  <span>{slot}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className='sprite-muted sprite-hint'>No slot matches “{slotFilter.trim()}”.</p>
        )}
      </section>

      <section aria-labelledby={`${idPrefix}-export`}>
        <h4 className='sprite-label sprite-tools-heading' id={`${idPrefix}-export`}>
          Export
        </h4>
        <label className='sprite-field'>
          <span>Output size</span>
          <SpriteSelect
            onChange={(event) => {
              setExportSize(event.target.value)
            }}
            value={exportSize}
          >
            {EXPORT_SIZES.map((size) => (
              <option key={size.value} value={size.value}>
                {size.label}
              </option>
            ))}
          </SpriteSelect>
        </label>
        <label className='sprite-check'>
          <input
            checked={isExportTransparent}
            onChange={(event) => {
              setIsExportTransparent(event.target.checked)
            }}
            type='checkbox'
          />
          <span>Transparent PNG</span>
        </label>
        <div className='sprite-export-actions'>
          <button
            className={PRESSED_CONTROL_CLASS}
            disabled={exports.isExporting}
            onClick={() => {
              exportSprite('png')
            }}
            type='button'
          >
            Snapshot PNG
          </button>
          <button
            className={PRESSED_CONTROL_CLASS}
            disabled={
              !renderer.canRecord ||
              exports.isExporting ||
              getSpriteClipDuration(clip, options) <= 0
            }
            onClick={() => {
              exportSprite('webm')
            }}
            type='button'
          >
            Export loop · WebM
          </button>
          {exports.isExporting ? (
            <button className={PRESSED_CONTROL_CLASS} onClick={exports.cancel} type='button'>
              Cancel export
            </button>
          ) : null}
          {exports.result ? (
            <a
              className={PRESSED_CONTROL_CLASS}
              download={exports.result.filename}
              href={exports.result.url}
            >
              Download {exports.result.filename.endsWith('.png') ? 'PNG' : 'WebM'}
            </a>
          ) : null}
        </div>
        <p className='sprite-muted sprite-hint'>
          {renderer.canRecord
            ? 'Video records one loop at 1× speed with the background.'
            : 'This browser supports PNG snapshots here.'}
        </p>
        {exports.status ? (
          <p className='sprite-muted sprite-hint' role='status'>
            {exports.status}
          </p>
        ) : null}
        <a
          className='sprite-muted sprite-hint underline'
          href={`${import.meta.env.BASE_URL}licenses/spine-runtimes-4.1.23.txt`}
        >
          Spine Runtimes license
        </a>
      </section>
    </div>
  )
}
