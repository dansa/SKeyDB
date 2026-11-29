import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react'

import {FaPause, FaPlay, FaSliders} from 'react-icons/fa6'

import type {AwakenerForm} from '@/domain/awakener-forms'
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
import {
  readSpriteBackground,
  readSpriteSceneOptions,
  writeSpriteBackground,
  writeSpriteSceneOptions,
} from './sprite-scene-preferences'
import {
  readSpriteViewerMemory,
  writeSpriteViewerMemory,
  type SpriteRailMode,
} from './sprite-viewer-memory'
import {SpriteExportPanel} from './SpriteExportPanel'
import {SpriteSelect} from './SpriteSelect'
import {
  SpriteBackgroundControl,
  SpriteSkinControl,
  SpriteStageToolbar,
  SpriteTouchMoveControl,
  type SpriteSkinControlProps,
} from './SpriteStageControls'
import {SpriteToolsSurface} from './SpriteToolsSurface'
import {useSpriteRenderer, type SpritePlaybackSource, type SpriteSession} from './useSpriteRenderer'
import {useSpriteViewport} from './useSpriteViewport'

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const
const PAN_STEP = 40
const PRESSED_CONTROL_CLASS = 'ui-compact-control ui-compact-control--pressed'

type ClipOptionKey = keyof SpriteClipOptions

const TOOL_SECTIONS = [
  {value: 'export', label: 'Export'},
  {value: 'parts', label: 'Parts'},
] as const

function getClipExtras(clip: SpriteClip): string[] {
  return [clip.hasEffects && 'Effects', clip.sequence && 'Sequence'].filter(
    (label): label is string => typeof label === 'string',
  )
}

interface SpriteStageKeyHandlers {
  fit: () => void
  panBy: (x: number, y: number) => void
  setZoom: (multiplier: number) => void
  stepClip: (offset: number) => void
  togglePlaying: (() => void) | undefined
}

function getStageKeyAction(
  key: string,
  largeStep: boolean,
  {fit, panBy, setZoom, stepClip, togglePlaying}: SpriteStageKeyHandlers,
): (() => void) | undefined {
  const step = largeStep ? PAN_STEP * 3 : PAN_STEP
  const pans: Partial<Record<string, [number, number]>> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const offset = pans[key]
  if (offset)
    return () => {
      panBy(...offset)
    }
  switch (key) {
    case '+':
    case '=':
      return () => {
        setZoom(1.25)
      }
    case '-':
      return () => {
        setZoom(1 / 1.25)
      }
    case '0':
      return fit
    case ' ':
    case 'k':
      return togglePlaying
    case '[':
      return () => {
        stepClip(-1)
      }
    case ']':
      return () => {
        stepClip(1)
      }
    default:
      return undefined
  }
}

function stepClipName(
  clips: readonly SpriteClip[] | undefined,
  current: string | undefined,
  offset: number,
) {
  if (!clips?.length) return undefined
  const index = clips.findIndex((entry) => entry.name === current)
  return clips.at((index + offset) % clips.length)?.name
}

function handleSpriteStageShortcut(
  event: KeyboardEvent<HTMLDivElement>,
  handlers: SpriteStageKeyHandlers,
) {
  if (event.target !== event.currentTarget || !handlers.togglePlaying) return
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const action = getStageKeyAction(event.key, event.shiftKey, handlers)
  if (!action) return
  event.preventDefault()
  event.stopPropagation()
  action()
}

function SpriteStageKeysHint({id}: {id: string}) {
  return (
    <>
      <p className='sr-only' id={id}>
        Drag or use the arrow keys to pan. Plus and minus zoom, 0 resets the view, Space plays or
        pauses, and the bracket keys switch animations.
      </p>
      <p aria-hidden='true' className='sprite-stage-keys'>
        <kbd>←↑↓→</kbd> pan <kbd>+</kbd>
        <kbd>−</kbd> zoom <kbd>0</kbd> reset <kbd>Space</kbd> play <kbd>[</kbd>
        <kbd>]</kbd> animation
      </p>
    </>
  )
}

function findClip(rig: SpriteRig | undefined, name: string | undefined) {
  if (!rig) return undefined
  return (
    rig.clips.find((candidate) => candidate.name === name) ??
    rig.clips.find((candidate) => candidate.name === rig.initialAnimation)
  )
}

export function AwakenerDetailSprite({
  awakener,
  form,
}: {
  awakener: Awakener
  form?: Pick<AwakenerForm, 'key' | 'name'>
}) {
  const memoryKey = form ? `${awakener.id}:${form.key}` : awakener.id
  return (
    <SpriteLoader
      awakener={awakener}
      displayName={formatAwakenerNameForUi(form?.name ?? awakener.name)}
      formKey={form?.key}
      key={memoryKey}
      memoryKey={memoryKey}
    />
  )
}

type SpriteLoadState =
  | {status: 'loading' | 'missing' | 'error'}
  | {status: 'ready'; source: SpriteModelSource}

function SpriteLoader({
  awakener,
  displayName,
  formKey,
  memoryKey,
}: {
  awakener: Awakener
  displayName: string
  formKey?: string
  memoryKey: string
}) {
  const [state, setState] = useState<SpriteLoadState>({status: 'loading'})
  const [attempt, setAttempt] = useState(0)
  const realmAccent = getRealmAccent(awakener.realm)
  const {ingameId, unreleased} = awakener

  useEffect(() => {
    if (!ingameId || unreleased) return
    const controller = new AbortController()
    void loadSpriteModel(ingameId, controller.signal, formKey)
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
  }, [attempt, formKey, ingameId, unreleased])

  if (!ingameId || unreleased || state.status === 'missing') {
    return (
      <SpriteMessageStage realmAccent={realmAccent}>
        <SpriteMessage
          detail='Its battle sprite hasn’t been added to SKeyDB.'
          title={`No sprite for ${displayName}`}
        />
      </SpriteMessageStage>
    )
  }
  if (state.status === 'error') {
    return (
      <SpriteMessageStage realmAccent={realmAccent}>
        <SpriteMessage
          detail='The sprite files didn’t load. Check your connection, then try again.'
          title={`Couldn’t load the sprite for ${displayName}`}
        >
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
        </SpriteMessage>
      </SpriteMessageStage>
    )
  }
  if (state.status !== 'ready') {
    return (
      <SpriteMessageStage realmAccent={realmAccent}>
        <SpriteMessage title='Loading sprite…' />
      </SpriteMessageStage>
    )
  }

  return (
    <SpriteViewer
      displayName={displayName}
      memoryKey={memoryKey}
      realmAccent={realmAccent}
      source={state.source}
    />
  )
}

function SpriteMessageStage({children, realmAccent}: {children: ReactNode; realmAccent: string}) {
  return (
    <div className='sprite-viewer'>
      <div className='sprite-viewer-layout'>
        <div className='sprite-main'>
          <div
            className='sprite-stage sprite-stage--message'
            style={{'--sprite-realm': realmAccent} as CSSProperties}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

function SpriteMessage({
  children,
  detail,
  title,
}: {
  children?: ReactNode
  detail?: string
  title: string
}) {
  return (
    <div className='sprite-message' role='status'>
      <p className='sprite-message-title'>{title}</p>
      {detail ? <p className='sprite-message-detail'>{detail}</p> : null}
      {children ? <div className='sprite-message-actions'>{children}</div> : null}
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

function useSpriteAppearance(base: SpriteModelSource, initialSkinId: string) {
  const [selection, setSelection] = useState<SpriteAppearanceSelection>(() => ({
    id: base.skins?.[initialSkinId] ? initialSkinId : '',
  }))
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

interface SpriteStageError {
  title: string
  onRetry: () => void
  onUseDefault?: () => void
}

function getStageError(
  appearance: ReturnType<typeof useSpriteAppearance>,
  displayName: string,
  selectSkin: (id: string) => void,
): SpriteStageError | undefined {
  if (!appearance.failed) return undefined
  const {skin} = appearance
  return {
    title: skin
      ? `Couldn’t load the ${skin.label} skin`
      : `Couldn’t load the sprite for ${displayName}`,
    onRetry: () => {
      selectSkin(appearance.selection.id)
    },
    onUseDefault: skin
      ? () => {
          selectSkin('')
        }
      : undefined,
  }
}

function SpriteAnimationList({
  clips,
  current,
  onSelect,
}: {
  clips: readonly SpriteClip[]
  current: string
  onSelect: (name: string) => void
}) {
  return (
    <>
      <p className='sprite-label sprite-rail-heading'>{clips.length} animations</p>
      <ul>
        {clips.map((entry) => {
          const extras = getClipExtras(entry)
          return (
            <li key={entry.name}>
              <button
                aria-current={entry.name === current ? 'true' : undefined}
                className='detail-reader-index-entry sprite-clip-entry'
                onClick={() => {
                  onSelect(entry.name)
                }}
                title={entry.label === entry.name ? undefined : entry.name}
                type='button'
              >
                <span className='sprite-clip-name'>{entry.label}</span>
                <span className='sprite-clip-duration'>{formatSpriteSeconds(entry.duration)}s</span>
                {extras.length > 0 ? (
                  <span className='sprite-clip-extras'>{extras.join(' · ')}</span>
                ) : null}
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function SpriteViewer({
  displayName,
  memoryKey,
  realmAccent,
  source: baseSource,
}: {
  displayName: string
  memoryKey: string
  realmAccent: string
  source: SpriteModelSource
}) {
  const [remembered] = useState(() => readSpriteViewerMemory(memoryKey))
  const appearance = useSpriteAppearance(baseSource, remembered.skinId)
  const {source} = appearance
  const previewName = appearance.skin ? `${displayName} · ${appearance.skin.label}` : displayName
  const [session, setSession] = useState<SpriteSession>()
  const [clipName, setClipName] = useState(remembered.clipName)
  const [battleSlots, setBattleSlots] = useState<Record<string, string>>({})
  const [options, setOptions] = useState(readSpriteSceneOptions)
  const [background, setBackground] = useState(readSpriteBackground)
  const [hiddenSlots, setHiddenSlots] = useState<ReadonlySet<string>>(() => new Set())
  const [railMode, setRailMode] = useState<SpriteRailMode>(remembered.railMode)
  const [isToolsDrawerOpen, setToolsDrawerOpen] = useState(false)
  const viewerRef = useRef<HTMLDivElement>(null)
  const toolsId = useId()
  const rig = session?.rig
  const clip = findClip(rig, clipName)
  const battleSlot = clip ? battleSlots[clip.name] : undefined
  const selectedBattleSlot = clip
    ? (battleSlot ?? source?.model.effects[clip.name]?.defaultBattleSlot ?? '1')
    : undefined

  function selectClip(name: string) {
    setClipName(name)
    writeSpriteViewerMemory(memoryKey, {clipName: name})
  }

  function selectRailMode(mode: SpriteRailMode) {
    setRailMode(mode)
    writeSpriteViewerMemory(memoryKey, {railMode: mode})
  }

  function selectSkin(id: string) {
    setSession(undefined)
    if (id !== appearance.selection.id) {
      setClipName(undefined)
      setBattleSlots({})
      setHiddenSlots(new Set())
      writeSpriteViewerMemory(memoryKey, {skinId: id, clipName: undefined})
    }
    appearance.select(id)
  }

  function toggleOption(key: ClipOptionKey) {
    const next = {...options, [key]: !options[key]}
    setOptions(next)
    writeSpriteSceneOptions(next)
  }

  const stageError = getStageError(appearance, displayName, selectSkin)

  return (
    <div className='sprite-viewer' data-detail-result-navigation-boundary='' ref={viewerRef}>
      <div className='sprite-viewer-layout ui-scrollbar'>
        <SpritePlayer
          isToolsDrawerOpen={isToolsDrawerOpen}
          background={background}
          battleSlot={battleSlot}
          clip={clip}
          displayName={previewName}
          hiddenSlots={hiddenSlots}
          onBackgroundChange={(next) => {
            setBackground(next)
            writeSpriteBackground(next)
          }}
          onBattleSlotChange={(nextSlot) => {
            if (clip) setBattleSlots((previous) => ({...previous, [clip.name]: nextSlot}))
          }}
          onError={() => {
            setSession(undefined)
            setToolsDrawerOpen(false)
            appearance.fail()
          }}
          onReady={setSession}
          onSelectClip={selectClip}
          onOpenTools={() => {
            selectRailMode('tools')
            setToolsDrawerOpen(true)
          }}
          onToggleOption={toggleOption}
          options={options}
          realmAccent={realmAccent}
          selectedBattleSlot={selectedBattleSlot}
          session={session}
          skinSelect={
            baseSource.skins && Object.keys(baseSource.skins).length > 0
              ? {options: baseSource.skins, value: appearance.selection.id, onChange: selectSkin}
              : undefined
          }
          source={source}
          stageError={stageError}
          toolsId={toolsId}
        />
        {source && rig && clip ? (
          <aside aria-label='Sprite options' className='sprite-rail'>
            <div aria-label='Options view' className='sprite-rail-switch' role='group'>
              {(['animations', 'tools'] as const).map((mode) => (
                <button
                  aria-pressed={railMode === mode}
                  className={`${PRESSED_CONTROL_CLASS} ui-compact-control--dense`}
                  key={mode}
                  onClick={() => {
                    selectRailMode(mode)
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
            >
              <SpriteAnimationList clips={rig.clips} current={clip.name} onSelect={selectClip} />
            </div>
            <SpriteToolsSurface
              active={railMode === 'tools'}
              drawerOpen={isToolsDrawerOpen}
              id={toolsId}
              onDismiss={() => {
                setToolsDrawerOpen(false)
              }}
              viewerRef={viewerRef}
            >
              <SpriteTools
                background={background}
                clip={clip}
                displayName={previewName}
                hiddenSlots={hiddenSlots}
                onHiddenSlotsChange={setHiddenSlots}
                options={options}
                renderer={session.renderer}
                rig={rig}
              />
            </SpriteToolsSurface>
          </aside>
        ) : stageError ? null : (
          <aside aria-hidden='true' className='sprite-rail sprite-rail--pending'>
            <div className='sprite-rail-panel' data-active=''>
              <p className='sprite-label sprite-rail-heading'>Loading animations…</p>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}

interface SpritePlayerProps {
  isToolsDrawerOpen: boolean
  background: string | null
  battleSlot: string | undefined
  clip: SpriteClip | undefined
  displayName: string
  hiddenSlots: ReadonlySet<string>
  onBackgroundChange: (background: string | null) => void
  onBattleSlotChange: (slot: string) => void
  onError: () => void
  onReady: (session: SpriteSession) => void
  onSelectClip: (name: string) => void
  onToggleOption: (key: ClipOptionKey) => void
  onOpenTools: () => void
  options: SpriteClipOptions
  realmAccent: string
  selectedBattleSlot: string | undefined
  session: SpriteSession | undefined
  skinSelect: SpriteSkinControlProps | undefined
  source: SpriteModelSource | undefined
  stageError: SpriteStageError | undefined
  toolsId: string
}

function SpritePlayer({
  isToolsDrawerOpen,
  background,
  battleSlot,
  clip,
  displayName,
  hiddenSlots,
  onBackgroundChange,
  onBattleSlotChange,
  onError,
  onReady,
  onSelectClip,
  onToggleOption,
  onOpenTools,
  options,
  realmAccent,
  selectedBattleSlot,
  session,
  skinSelect,
  source,
  stageError,
  toolsId,
}: SpritePlayerProps) {
  const mainRef = useRef<HTMLDivElement>(null)
  const [fitScene, setFitScene] = useState(false)
  const canFitScene = supportsSpriteSceneFit(clip, options)
  const framing: SpriteFraming = canFitScene && fitScene ? 'scene' : 'character'
  const renderer = session?.renderer
  const {
    canvasRef,
    canPanWithTouch,
    endPan,
    fit,
    fitOnDoubleClick,
    isMoveMode,
    pan,
    panBy,
    setZoom,
    stageRef,
    startPan,
    toggleMoveMode,
    view,
  } = useSpriteViewport(Boolean(renderer))
  const {playback, effectsStatus} = useSpriteRenderer(canvasRef, source, onReady, onError)
  const keysHintId = useId()
  const clips = session?.rig.clips

  useEffect(() => {
    if (renderer && clip)
      renderer.configure({clip, options, battleSlot, hiddenSlots, view, framing})
  }, [battleSlot, clip, framing, hiddenSlots, options, renderer, view])

  function handleStageKey(event: KeyboardEvent<HTMLDivElement>) {
    handleSpriteStageShortcut(event, {
      fit,
      panBy,
      setZoom,
      stepClip: (offset) => {
        const next = stepClipName(clips, clip?.name, offset)
        if (next) onSelectClip(next)
      },
      togglePlaying: renderer?.togglePlaying,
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
          aria-describedby={renderer ? keysHintId : undefined}
          aria-label='Sprite stage'
          className='sprite-stage'
          data-custom-background={background ? '' : undefined}
          data-has-skins={skinSelect ? '' : undefined}
          data-touch-pan={canPanWithTouch || undefined}
          onDoubleClick={fitOnDoubleClick}
          onKeyDown={handleStageKey}
          onLostPointerCapture={endPan}
          onPointerCancel={endPan}
          onPointerDown={startPan}
          onPointerMove={pan}
          onPointerUp={endPan}
          ref={stageRef}
          role='group'
          style={stageStyle}
          tabIndex={renderer ? 0 : undefined}
        >
          <SpriteStageArtwork
            canvasRef={canvasRef}
            clip={clip}
            displayName={displayName}
            effectsStatus={effectsStatus}
            error={stageError}
            showCanvas={Boolean(source)}
            skinId={skinSelect?.value}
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
            <SpriteBackgroundControl onChange={onBackgroundChange} value={background} />
          </SpriteStageToolbar>
          {renderer ? <SpriteStageKeysHint id={keysHintId} /> : null}
        </div>
        {clip ? (
          <SpriteClipOptionGroup
            battleSlot={selectedBattleSlot}
            clip={clip}
            onBattleSlotChange={onBattleSlotChange}
            onToggle={onToggleOption}
            onToggleSceneFit={() => {
              setFitScene((current) => !current)
              fit()
            }}
            options={options}
            sceneFit={canFitScene ? fitScene : undefined}
          />
        ) : null}
      </div>

      <div className='sprite-player-controls'>
        <SpriteTransport playback={playback} renderer={renderer} />
        <SpriteTouchMoveControl
          active={isMoveMode}
          onToggle={toggleMoveMode}
          ready={Boolean(renderer)}
          zoom={view.zoom}
        />
      </div>

      <SpriteClipPicker
        clip={clip}
        clips={clips}
        isToolsDrawerOpen={isToolsDrawerOpen}
        onOpenTools={onOpenTools}
        onSelectClip={onSelectClip}
        ready={Boolean(renderer)}
        toolsId={toolsId}
      />
    </div>
  )
}

function SpriteStageArtwork({
  canvasRef,
  clip,
  displayName,
  effectsStatus,
  error,
  showCanvas,
  skinId,
}: {
  canvasRef: Ref<HTMLCanvasElement>
  clip: SpriteClip | undefined
  displayName: string
  effectsStatus: SpriteEffectsStatus
  error: SpriteStageError | undefined
  showCanvas: boolean
  skinId: string | undefined
}) {
  return (
    <>
      {showCanvas ? (
        <canvas
          aria-label={clip ? `${displayName} sprite, ${clip.label}` : `${displayName} sprite`}
          className='sprite-stage-figure'
          key={skinId}
          ref={canvasRef}
          role='img'
        />
      ) : null}
      <SpriteStageStatus clip={clip} effectsStatus={effectsStatus} error={error} />
    </>
  )
}

function SpriteClipPicker({
  clip,
  clips,
  isToolsDrawerOpen,
  onOpenTools,
  onSelectClip,
  ready,
  toolsId,
}: {
  clip: SpriteClip | undefined
  clips: readonly SpriteClip[] | undefined
  isToolsDrawerOpen: boolean
  onOpenTools: () => void
  onSelectClip: (name: string) => void
  ready: boolean
  toolsId: string
}) {
  const clipSelectId = useId()
  return (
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
        {clips?.map((entry) => {
          const extras = getClipExtras(entry)
          return (
            <option key={entry.name} value={entry.name}>
              {extras.length > 0 ? `${entry.label} (${extras.join(', ')})` : entry.label}
            </option>
          )
        })}
      </SpriteSelect>
      <button
        aria-controls={toolsId}
        aria-expanded={isToolsDrawerOpen}
        aria-haspopup='dialog'
        className={`${PRESSED_CONTROL_CLASS} sprite-tools-disclosure`}
        disabled={!ready}
        onClick={(event) => {
          event.currentTarget.focus({preventScroll: true})
          onOpenTools()
        }}
        type='button'
      >
        <FaSliders aria-hidden='true' /> Tools
      </button>
    </div>
  )
}

function SpriteStageStatus({
  clip,
  effectsStatus,
  error,
}: {
  clip: SpriteClip | undefined
  effectsStatus: SpriteEffectsStatus
  error: SpriteStageError | undefined
}) {
  if (error) {
    return (
      <div className='sprite-stage-overlay'>
        <SpriteMessage detail='Check your connection, then try again.' title={error.title}>
          <button className={PRESSED_CONTROL_CLASS} onClick={error.onRetry} type='button'>
            Retry
          </button>
          {error.onUseDefault ? (
            <button className={PRESSED_CONTROL_CLASS} onClick={error.onUseDefault} type='button'>
              Use default skin
            </button>
          ) : null}
        </SpriteMessage>
      </div>
    )
  }
  if (!clip) {
    return (
      <div className='sprite-stage-overlay sprite-stage-overlay--passive'>
        <SpriteMessage title='Loading sprite…' />
      </div>
    )
  }
  return (
    <>
      <p className='sprite-stage-clip' title={clip.name}>
        {clip.label}
      </p>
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
        {duration
          ? `${formatSpriteSeconds(clock.time)} / ${formatSpriteSeconds(duration)} s`
          : '– / – s'}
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

function SpriteClipOptionGroup({
  battleSlot,
  clip,
  onBattleSlotChange,
  onToggle,
  onToggleSceneFit,
  options,
  sceneFit,
}: {
  battleSlot: string | undefined
  clip: SpriteClip
  onBattleSlotChange: (slot: string) => void
  onToggle: (key: ClipOptionKey) => void
  onToggleSceneFit: () => void
  options: SpriteClipOptions
  sceneFit: boolean | undefined
}) {
  const battleSlotId = useId()
  if (getClipExtras(clip).length === 0) return null
  const battleSlots = options.effects ? clip.battleSlots : undefined
  return (
    <div aria-label={`${clip.label} scene options`} className='sprite-clip-options' role='group'>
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
      {clip.sequence?.travelSupported && options.sequence ? (
        <ClipOptionToggle
          label='Preview travel'
          onToggle={onToggle}
          optionKey='travel'
          options={options}
          title='Illustrative movement to and from the target'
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
      {battleSlots && battleSlots.length > 1 ? (
        <span className='sprite-option-select'>
          <label className='sr-only' htmlFor={battleSlotId}>
            Battle position
          </label>
          <SpriteSelect
            id={battleSlotId}
            onChange={(event) => {
              onBattleSlotChange(event.target.value)
            }}
            title='Battle position'
            value={battleSlot}
          >
            {battleSlots.map((slot) => (
              <option key={slot.id} value={slot.id}>
                {slot.label}
              </option>
            ))}
          </SpriteSelect>
        </span>
      ) : null}
    </div>
  )
}

interface ClipOptionToggleProps {
  label: string
  onToggle: (key: ClipOptionKey) => void
  optionKey: ClipOptionKey
  options: SpriteClipOptions
  title?: string
}

function ClipOptionToggle({label, onToggle, optionKey, options, title}: ClipOptionToggleProps) {
  return (
    <button
      aria-pressed={options[optionKey]}
      className={`${PRESSED_CONTROL_CLASS} sprite-option`}
      onClick={() => {
        onToggle(optionKey)
      }}
      title={title}
      type='button'
    >
      {label}
    </button>
  )
}

interface SpriteToolsProps {
  background: string | null
  displayName: string
  clip: SpriteClip
  hiddenSlots: ReadonlySet<string>
  onHiddenSlotsChange: (hiddenSlots: ReadonlySet<string>) => void
  options: SpriteClipOptions
  renderer: SpriteRenderer
  rig: SpriteRig
}

const slotNameOrder = new Intl.Collator('en', {numeric: true})

function SpriteTools({
  background,
  clip,
  displayName,
  hiddenSlots,
  onHiddenSlotsChange,
  options,
  renderer,
  rig,
}: SpriteToolsProps) {
  const [activeSection, setActiveSection] =
    useState<(typeof TOOL_SECTIONS)[number]['value']>('export')
  const contentRef = useRef<HTMLDivElement>(null)
  const [slotFilter, setSlotFilter] = useState('')
  const idPrefix = useId()
  const showParts = activeSection === 'parts'
  const clipName = clip.name
  const fullSequence = options.sequence && clip.sequence !== undefined
  const usedSlots = useMemo(
    () => (showParts ? renderer.getVisibleSlots(clipName, fullSequence) : undefined),
    [clipName, fullSequence, renderer, showParts],
  )
  const orderedSlots = useMemo(
    () =>
      rig.slots.toSorted(
        (a, b) =>
          Number(usedSlots?.has(b) ?? false) - Number(usedSlots?.has(a) ?? false) ||
          slotNameOrder.compare(a, b),
      ),
    [rig.slots, usedSlots],
  )
  const normalizedFilter = slotFilter.trim().toLowerCase()
  const visibleSlots = normalizedFilter
    ? orderedSlots.filter((slot) => slot.toLowerCase().includes(normalizedFilter))
    : orderedSlots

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
        <section aria-label='Export' hidden={activeSection !== 'export'} id={`${idPrefix}-export`}>
          <SpriteExportPanel
            active={activeSection === 'export'}
            background={background}
            duration={getSpriteClipDuration(clip, options)}
            filename={`${displayName}-${clip.name}`}
            renderer={renderer}
          />
        </section>

        <section aria-label='Parts' hidden={!showParts} id={`${idPrefix}-parts`}>
          <p className='sprite-muted sprite-hint'>
            Dimmed parts don’t appear in this animation. You can still toggle them.
          </p>
          <span hidden id={`${idPrefix}-unused-part`}>
            Unused in this animation
          </span>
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
              {visibleSlots.map((slot) => {
                const unused = usedSlots?.has(slot) === false
                return (
                  <li data-unused={unused || undefined} key={slot}>
                    <label className='sprite-check'>
                      <input
                        aria-describedby={unused ? `${idPrefix}-unused-part` : undefined}
                        checked={!hiddenSlots.has(slot)}
                        onChange={(event) => {
                          setSlotHidden(slot, !event.target.checked)
                        }}
                        type='checkbox'
                      />
                      <span>{slot}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className='sprite-muted sprite-hint'>No slot matches “{slotFilter.trim()}”.</p>
          )}
        </section>
      </div>
      <p className='sprite-tools-credit'>
        <a
          className='sprite-hint-link'
          href={`${import.meta.env.BASE_URL}licenses/spine-runtimes-4.1.23.txt`}
        >
          Spine Runtimes license
        </a>
      </p>
    </div>
  )
}
