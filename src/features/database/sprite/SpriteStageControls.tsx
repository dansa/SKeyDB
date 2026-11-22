import {useEffect, useRef, useState, type ReactNode, type RefObject} from 'react'

import {
  FaArrowDown,
  FaArrowLeft,
  FaArrowRight,
  FaArrowsUpDownLeftRight,
  FaChevronDown,
  FaArrowUp,
  FaCompress,
  FaExpand,
  FaMinus,
  FaPlus,
} from 'react-icons/fa6'

import type {SpriteSkin} from './sprite-assets'
import {MAX_SPRITE_ZOOM, MIN_SPRITE_ZOOM} from './useSpriteViewport'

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
  detailsRef?: RefObject<HTMLDetailsElement | null>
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

export interface SpriteSkinControlProps {
  options: Record<string, SpriteSkin>
  value: string
  onChange: (id: string) => void
}

export function SpriteSkinControl({options, value, onChange}: SpriteSkinControlProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const defaultLabel = 'Default skin'
  const choices = [
    ['', defaultLabel],
    ...Object.entries(options).map(([id, skin]) => [id, skin.label]),
  ]
  const label = choices.find(([id]) => id === value)?.[1] ?? defaultLabel

  return (
    <StageDisclosure
      className='sprite-skin-control'
      detailsRef={detailsRef}
      label={`Skin (${label})`}
      title='Change skin'
      trigger={
        <>
          <span className='sprite-skin-label'>{label}</span>
          <FaChevronDown aria-hidden='true' className='sprite-chevron' />
        </>
      }
    >
      <div aria-label='Skins' className='sprite-skin-options' role='group'>
        {choices.map(([id, name]) => (
          <button
            aria-pressed={id === value}
            className='ui-compact-control ui-compact-control--pressed'
            key={id}
            onClick={() => {
              closeStageDisclosure(detailsRef.current)
              if (id !== value) onChange(id)
            }}
            type='button'
          >
            {name}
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
  children,
  fullscreenTarget,
  onReset,
  onZoom,
  ready,
  zoom,
}: {
  children?: ReactNode
  fullscreenTarget: RefObject<HTMLDivElement | null>
  onReset: () => void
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
      <button
        aria-label='Reset view to 100%'
        className='sprite-stage-button sprite-stage-zoom'
        disabled={!ready}
        onClick={onReset}
        title='Reset zoom and pan'
        type='button'
      >
        {Math.round(zoom * 100)}%
      </button>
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
      {children}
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
