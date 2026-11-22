import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
} from 'react'

import {FaChevronDown, FaPause, FaPlay} from 'react-icons/fa6'

import type {Awakener} from '@/domain/awakeners'
import {formatAwakenerNameForUi} from '@/domain/name-format'
import {getRealmAccent} from '@/domain/realms'

import {loadSpriteModel, loadSpriteSkin, type SpriteModelSource} from './sprite-assets'
import {
  formatSpriteSeconds,
  getSpriteClipDuration,
  supportsSpriteSceneFit,
  type SpriteClip,
  type SpriteClipOptions,
  type SpriteRig,
  type SpriteRenderer,
  type SpriteFraming,
  type SpriteEffectsStatus,
  type SpritePlayback,
} from './sprite-rig'

import '@/features/database/detail/DetailIndexedReader.css'
import './AwakenerDetailSprite.css'
import {readSpriteSceneOptions, writeSpriteSceneOptions} from './sprite-scene-preferences'
import {
  SpritePanControl,
  SpriteSkinControl,
  SpriteStageToolbar,
  type SpriteSkinControlProps,
} from './SpriteStageControls'
import {useSpriteExport} from './useSpriteExport'
import {useSpriteRenderer, type SpritePlaybackSource, type SpriteSession} from './useSpriteRenderer'
import {useSpriteViewport} from './useSpriteViewport'

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const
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

const TOOL_SECTIONS = [
  {value: 'scene', label: 'Scene'},
  {value: 'parts', label: 'Parts'},
  {value: 'export', label: 'Export'},
] as const

function getClipExtras(clip: SpriteClip): string[] {
  return [clip.hasEffects && 'Effects', clip.sequence && 'Sequence'].filter(
    (label): label is string => typeof label === 'string',
  )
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
      <SpriteLoadError
        displayName={displayName}
        onRetry={() => {
          setState({status: 'loading'})
          setAttempt((current) => current + 1)
        }}
      />
    )
  }
  if (state.status !== 'ready') {
    return <SpriteLoading />
  }

  return (
    <SpriteViewer
      displayName={displayName}
      realmAccent={getRealmAccent(awakener.realm)}
      source={state.source}
    />
  )
}

function SpriteLoading() {
  return (
    <div className='sprite-empty' role='status'>
      Loading sprite…
    </div>
  )
}

function SpriteLoadError({displayName, onRetry}: {displayName: string; onRetry: () => void}) {
  return (
    <div className='sprite-empty sprite-load-error'>
      <p role='status'>Couldn’t load the sprite for {displayName}.</p>
      <button className={PRESSED_CONTROL_CLASS} onClick={onRetry} type='button'>
        Retry
      </button>
    </div>
  )
}

interface SpriteAppearanceSelection {
  id: string
}
type SpriteAppearanceResult = {selection: SpriteAppearanceSelection} & (
  | {source: SpriteModelSource}
  | {failed: true}
)

function useSpriteAppearance(base: SpriteModelSource) {
  const [selection, setSelection] = useState<SpriteAppearanceSelection>({id: ''})
  const [result, setResult] = useState<SpriteAppearanceResult>()
  const skin = base.skins?.[selection.id]

  useEffect(() => {
    if (!skin) return
    const controller = new AbortController()
    void loadSpriteSkin(base, skin, controller.signal)
      .then((source) => {
        if (!controller.signal.aborted) setResult({selection, source})
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({selection, failed: true})
      })
    return () => {
      controller.abort()
    }
  }, [base, selection, skin])

  function select(id: string) {
    setSelection({id})
  }

  const outcome = result?.selection === selection ? result : undefined
  const failed = outcome !== undefined && 'failed' in outcome
  return {
    selection,
    skin,
    failed,
    source: failed ? undefined : skin ? outcome?.source : base,
    select,
    fail: () => {
      setResult({selection, failed: true})
    },
  }
}

function SpriteViewer({
  displayName,
  realmAccent,
  source: baseSource,
}: {
  displayName: string
  realmAccent: string
  source: SpriteModelSource
}) {
  const appearance = useSpriteAppearance(baseSource)
  const {source} = appearance
  const previewName = appearance.skin ? `${displayName} · ${appearance.skin.label}` : displayName
  const [session, setSession] = useState<SpriteSession>()
  const [clipName, setClipName] = useState<string>()
  const [battleSlots, setBattleSlots] = useState<Record<string, string>>({})
  const [options, setOptions] = useState(readSpriteSceneOptions)
  const [background, setBackground] = useState<string | null>(null)
  const [hiddenSlots, setHiddenSlots] = useState<ReadonlySet<string>>(() => new Set())
  const [railMode, setRailMode] = useState<RailMode>('animations')
  const [areToolsExpanded, setAreToolsExpanded] = useState(false)
  const toolsId = useId()
  const rig = session?.rig
  const clip = rig?.clips.find((candidate) => candidate.name === (clipName ?? rig.initialAnimation))
  const battleSlot = clip ? battleSlots[clip.name] : undefined

  function selectSkin(id: string) {
    setSession(undefined)
    setClipName(undefined)
    setBattleSlots({})
    setHiddenSlots(new Set())
    appearance.select(id)
  }

  function retrySkin() {
    selectSkin(appearance.selection.id)
  }

  function toggleOption(key: ClipOptionKey) {
    const next = {...options, [key]: !options[key]}
    setOptions(next)
    writeSpriteSceneOptions(next)
  }

  return (
    <div className='sprite-viewer' data-detail-result-navigation-boundary=''>
      <div className='sprite-viewer-layout ui-scrollbar'>
        <SpritePlayer
          areToolsExpanded={areToolsExpanded}
          background={background}
          battleSlot={battleSlot}
          clip={clip}
          displayName={previewName}
          hiddenSlots={hiddenSlots}
          onError={() => {
            setSession(undefined)
            appearance.fail()
          }}
          onRetry={appearance.failed ? retrySkin : undefined}
          onReady={setSession}
          onSelectClip={setClipName}
          onToggleTools={() => {
            setAreToolsExpanded((previous) => !previous)
          }}
          onToggleOption={toggleOption}
          options={options}
          realmAccent={realmAccent}
          session={session}
          skinSelect={
            baseSource.skins && Object.keys(baseSource.skins).length > 0
              ? {options: baseSource.skins, value: appearance.selection.id, onChange: selectSkin}
              : undefined
          }
          source={source}
          toolsId={toolsId}
        />
        {source && rig && clip ? (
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
                {rig.clips.map((entry) => {
                  const extras = getClipExtras(entry)
                  return (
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
                        <span className='sprite-clip-duration'>
                          {formatSpriteSeconds(entry.duration)}s
                        </span>
                        {extras.length > 0 ? (
                          <span className='sprite-clip-extras'>{extras.join(' · ')}</span>
                        ) : null}
                      </button>
                    </li>
                  )
                })}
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
                displayName={previewName}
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
  onRetry: (() => void) | undefined
  onSelectClip: (name: string) => void
  onToggleOption: (key: ClipOptionKey) => void
  onToggleTools: () => void
  options: SpriteClipOptions
  realmAccent: string
  session: SpriteSession | undefined
  skinSelect: SpriteSkinControlProps | undefined
  source: SpriteModelSource | undefined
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
  onRetry,
  onSelectClip,
  onToggleOption,
  onToggleTools,
  options,
  realmAccent,
  session,
  skinSelect,
  source,
  toolsId,
}: SpritePlayerProps) {
  const mainRef = useRef<HTMLDivElement>(null)
  const [fitScene, setFitScene] = useState(false)
  const canFitScene = supportsSpriteSceneFit(clip, options)
  const framing: SpriteFraming = canFitScene && fitScene ? 'scene' : 'character'
  const renderer = session?.renderer
  const {canvasRef, endPan, fit, fitOnDoubleClick, pan, panBy, setZoom, stageRef, startPan, view} =
    useSpriteViewport(Boolean(renderer))
  const {playback, effectsStatus} = useSpriteRenderer(canvasRef, source, onReady, onError)
  const clipSelectId = useId()

  useEffect(() => {
    if (renderer && clip)
      renderer.configure({clip, options, battleSlot, hiddenSlots, view, framing})
  }, [battleSlot, clip, framing, hiddenSlots, options, renderer, view])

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
          data-has-skins={skinSelect ? '' : undefined}
          data-zoomed={view.zoom > 1 || undefined}
          onDoubleClick={fitOnDoubleClick}
          onLostPointerCapture={endPan}
          onPointerCancel={endPan}
          onPointerDown={startPan}
          onPointerMove={pan}
          onPointerUp={endPan}
          ref={stageRef}
          style={stageStyle}
        >
          {source ? (
            <canvas
              aria-label={`${displayName} sprite`}
              className='sprite-stage-figure'
              key={skinSelect?.value}
              ref={canvasRef}
              role='img'
            />
          ) : null}
          <SpriteStageStatus
            clip={clip}
            displayName={displayName}
            effectsStatus={effectsStatus}
            onRetry={onRetry}
          />
          <SpriteStageToolbar
            fullscreenTarget={mainRef}
            onReset={fit}
            onZoom={setZoom}
            ready={Boolean(renderer)}
            zoom={view.zoom}
          >
            {skinSelect ? (
              <SpriteSkinControl
                {...skinSelect}
                onChange={(id) => {
                  fit()
                  setFitScene(false)
                  skinSelect.onChange(id)
                }}
              />
            ) : null}
          </SpriteStageToolbar>
          {renderer ? <SpritePanControl onPan={panBy} /> : null}
        </div>
        {clip ? (
          <SpriteClipOptionGroup
            clip={clip}
            options={options}
            onToggle={onToggleOption}
            sceneFit={canFitScene ? fitScene : undefined}
            onToggleSceneFit={() => {
              setFitScene((current) => !current)
              fit()
            }}
          />
        ) : null}
      </div>

      <SpriteTransport playback={playback} renderer={renderer} />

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
          {session?.rig.clips.map((entry) => {
            const extras = getClipExtras(entry)
            const hint = extras.length > 1 ? `${extras[0]} +` : extras[0]
            return (
              <option key={entry.name} value={entry.name}>
                {hint ? `${entry.name} · ${hint}` : entry.name}
              </option>
            )
          })}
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

function SpriteStageStatus({
  clip,
  displayName,
  effectsStatus,
  onRetry,
}: {
  clip: SpriteClip | undefined
  displayName: string
  effectsStatus: SpriteEffectsStatus
  onRetry: (() => void) | undefined
}) {
  if (onRetry) {
    return (
      <div className='sprite-preview-unavailable sprite-stage-error'>
        <SpriteLoadError displayName={displayName} onRetry={onRetry} />
      </div>
    )
  }
  if (!clip) {
    return (
      <p className='sprite-preview-unavailable' role='status'>
        Loading sprite…
      </p>
    )
  }
  return (
    <>
      <p className='sprite-stage-clip'>{clip.name}</p>
      {effectsStatus === 'loading' || effectsStatus === 'error' ? (
        <p className='sprite-stage-notice' role='status'>
          {effectsStatus === 'loading' ? 'Loading skill effects…' : 'Couldn’t load skill effects.'}
        </p>
      ) : null}
    </>
  )
}

const idlePlayback: SpritePlayback = {time: 0, duration: 0, isPlaying: false, speed: 1}

function SpriteTransport({
  playback,
  renderer,
}: {
  playback: SpritePlaybackSource
  renderer: SpriteRenderer | undefined
}) {
  const liveClock = useSyncExternalStore(playback.subscribe, playback.read)
  const clock = renderer ? liveClock : idlePlayback
  const duration = clock.duration
  const speedSelectId = useId()

  return (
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

function SpriteClipOptionGroup({
  clip,
  options,
  onToggle,
  sceneFit,
  onToggleSceneFit,
}: {
  clip: SpriteClip
  options: SpriteClipOptions
  onToggle: (key: ClipOptionKey) => void
  sceneFit: boolean | undefined
  onToggleSceneFit: () => void
}) {
  if (getClipExtras(clip).length === 0) return null
  return (
    <div aria-label={`${clip.name} scene options`} className='sprite-clip-options' role='group'>
      {clip.hasEffects ? (
        <ClipOptionToggle
          label='Skill effects'
          onToggle={onToggle}
          optionKey='effects'
          options={options}
        />
      ) : null}
      {clip.sequence ? (
        <ClipOptionToggle
          label='Full sequence'
          onToggle={onToggle}
          optionKey='sequence'
          options={options}
        />
      ) : null}
      {sceneFit !== undefined ? (
        <button
          aria-pressed={sceneFit}
          className={`${PRESSED_CONTROL_CLASS} sprite-option`}
          onClick={onToggleSceneFit}
          title='Fit the character, enabled effects, and travel'
          type='button'
        >
          Fit whole scene
        </button>
      ) : null}
    </div>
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
  const [activeSection, setActiveSection] =
    useState<(typeof TOOL_SECTIONS)[number]['value']>('scene')
  const contentRef = useRef<HTMLDivElement>(null)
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
      <div aria-label='Tool sections' className='sprite-tools-sections' role='group'>
        {TOOL_SECTIONS.map((section) => (
          <button
            aria-controls={`${idPrefix}-${section.value}`}
            aria-pressed={activeSection === section.value}
            className={PRESSED_CONTROL_CLASS}
            key={section.value}
            onClick={() => {
              if (contentRef.current) contentRef.current.scrollTop = 0
              setActiveSection(section.value)
            }}
            type='button'
          >
            {section.label}
          </button>
        ))}
      </div>
      <div className='sprite-tools-content ui-scrollbar' ref={contentRef}>
        <section aria-label='Scene' hidden={activeSection !== 'scene'} id={`${idPrefix}-scene`}>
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

        <section aria-label='Parts' hidden={activeSection !== 'parts'} id={`${idPrefix}-parts`}>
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
            <ul className='sprite-slot-list'>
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

        <section aria-label='Export' hidden={activeSection !== 'export'} id={`${idPrefix}-export`}>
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
    </div>
  )
}
