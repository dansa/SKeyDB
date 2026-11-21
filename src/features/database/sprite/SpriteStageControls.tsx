import {useEffect, useRef, useState, type ReactNode, type Ref, type RefObject} from 'react'

import {
  FaArrowDown,
  FaArrowLeft,
  FaArrowRight,
  FaArrowsUpDownLeftRight,
  FaArrowUp,
  FaChevronDown,
  FaCompress,
  FaExpand,
  FaMinus,
  FaPlus,
} from 'react-icons/fa6'

import type {SpriteFraming} from './sprite-rig'
import {MAX_SPRITE_ZOOM, MIN_SPRITE_ZOOM} from './useSpriteViewport'

const FRAMING_OPTIONS = [
  {value: 'character', label: 'Character'},
  {value: 'scene', label: 'Full scene'},
] as const
const PAN_DIRECTIONS = [
  {label: 'Left', key: 'ArrowLeft', icon: FaArrowLeft, x: -40, y: 0},
  {label: 'Up', key: 'ArrowUp', icon: FaArrowUp, x: 0, y: -40},
  {label: 'Down', key: 'ArrowDown', icon: FaArrowDown, x: 0, y: 40},
  {label: 'Right', key: 'ArrowRight', icon: FaArrowRight, x: 40, y: 0},
]

function closeStageDisclosure(details: HTMLDetailsElement | null) {
  details?.querySelector<HTMLElement>('summary')?.focus()
  if (details) details.open = false
}

function StageDisclosure({
  children,
  className,
  detailsRef,
  label,
  title,
  trigger,
}: {
  children: ReactNode
  className: string
  detailsRef?: Ref<HTMLDetailsElement>
  label: string
  title: string
  trigger: ReactNode
}) {
  return (
    <details
      className={className}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.stopPropagation()
        closeStageDisclosure(event.currentTarget)
      }}
      ref={detailsRef}
    >
      <summary aria-label={label} className='sprite-stage-button' title={title}>
        {trigger}
      </summary>
      {children}
    </details>
  )
}

function SpriteFramingControl({
  framing,
  onChange,
}: {
  framing: SpriteFraming
  onChange: (framing: SpriteFraming) => void
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const label = (framing === 'character' ? FRAMING_OPTIONS[0] : FRAMING_OPTIONS[1]).label

  return (
    <StageDisclosure
      className='sprite-fit'
      detailsRef={detailsRef}
      label={`Fit view (${label})`}
      title='Fit view'
      trigger={
        <>
          {label} <FaChevronDown aria-hidden='true' className='sprite-chevron' />
        </>
      }
    >
      <div aria-label='Framing' className='sprite-fit-options' role='group'>
        {FRAMING_OPTIONS.map((option) => (
          <button
            aria-pressed={framing === option.value}
            className='ui-compact-control ui-compact-control--pressed'
            key={option.value}
            onClick={() => {
              onChange(option.value)
              closeStageDisclosure(detailsRef.current)
            }}
            type='button'
          >
            {option.label}
          </button>
        ))}
      </div>
    </StageDisclosure>
  )
}

function SpriteFullscreenControl({target}: {target: RefObject<HTMLDivElement | null>}) {
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    function syncFullscreen() {
      setIsFullscreen(document.fullscreenElement === target.current)
    }

    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
    }
  }, [target])

  if (!document.fullscreenEnabled) return null

  function toggleFullscreen() {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : target.current?.requestFullscreen()
    void action?.catch(() => {
      setIsFullscreen(document.fullscreenElement === target.current)
    })
  }

  return (
    <button
      aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
      className='sprite-stage-button'
      onClick={toggleFullscreen}
      type='button'
    >
      {isFullscreen ? <FaCompress aria-hidden='true' /> : <FaExpand aria-hidden='true' />}
    </button>
  )
}

export function SpriteStageToolbar({
  framing,
  fullscreenTarget,
  onFramingChange,
  onZoom,
  ready,
  zoom,
}: {
  framing: SpriteFraming
  fullscreenTarget: RefObject<HTMLDivElement | null>
  onFramingChange: (framing: SpriteFraming) => void
  onZoom: (multiplier: number) => void
  ready: boolean
  zoom: number
}) {
  return (
    <div className='sprite-stage-tools'>
      <button
        aria-label='Zoom out'
        className='sprite-stage-button'
        disabled={!ready || zoom <= MIN_SPRITE_ZOOM}
        onClick={() => {
          onZoom(1 / 1.25)
        }}
        type='button'
      >
        <FaMinus aria-hidden='true' />
      </button>
      <output className='sprite-stage-zoom'>{Math.round(zoom * 100)}%</output>
      <button
        aria-label='Zoom in'
        className='sprite-stage-button'
        disabled={!ready || zoom >= MAX_SPRITE_ZOOM}
        onClick={() => {
          onZoom(1.25)
        }}
        type='button'
      >
        <FaPlus aria-hidden='true' />
      </button>
      {ready ? <SpriteFramingControl framing={framing} onChange={onFramingChange} /> : null}
      <SpriteFullscreenControl target={fullscreenTarget} />
    </div>
  )
}

export function SpritePanControl({onPan}: {onPan: (x: number, y: number) => void}) {
  return (
    <StageDisclosure
      className='sprite-pan'
      label='Pan sprite'
      title='Pan sprite'
      trigger={
        <>
          <FaArrowsUpDownLeftRight aria-hidden='true' /> Pan
        </>
      }
    >
      <div
        aria-label='Pan directions'
        className='sprite-pan-options'
        onKeyDown={(event) => {
          const direction = PAN_DIRECTIONS.find(({key}) => key === event.key)
          if (!direction || event.altKey || event.ctrlKey || event.metaKey) return
          event.preventDefault()
          event.stopPropagation()
          onPan(direction.x, direction.y)
        }}
        role='group'
      >
        {PAN_DIRECTIONS.map(({label, icon: Icon, x, y}) => (
          <button
            aria-label={`Pan ${label.toLowerCase()}`}
            className='sprite-stage-button'
            key={label}
            onClick={() => {
              onPan(x, y)
            }}
            type='button'
          >
            <Icon aria-hidden='true' />
          </button>
        ))}
      </div>
    </StageDisclosure>
  )
}
