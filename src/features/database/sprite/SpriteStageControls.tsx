import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'

import {
  FaArrowsUpDownLeftRight,
  FaCheck,
  FaChevronDown,
  FaCompress,
  FaExpand,
  FaMinus,
  FaPlus,
} from 'react-icons/fa6'

import type {SpriteSkin} from './sprite-assets'
import {MAX_SPRITE_ZOOM, MIN_SPRITE_ZOOM} from './useSpriteViewport'

const SPRITE_BACKGROUNDS = [
  {label: 'Default', value: null},
  {label: 'Slate', value: '#30343b'},
  {label: 'Black', value: '#000000'},
  {label: 'Green screen', value: '#00b140'},
] as const
const CUSTOM_BACKGROUND_SEED = '#30343b'
const HSB_SLIDERS = [
  {channel: 'hue', label: 'Hue', max: 360, unit: '°'},
  {channel: 'saturation', label: 'Saturation', max: 100, unit: '%'},
  {channel: 'brightness', label: 'Brightness', max: 100, unit: '%'},
] as const

interface HsbColor {
  hue: number
  saturation: number
  brightness: number
}

function closeStageDisclosure(details: HTMLDetailsElement | null) {
  details?.querySelector<HTMLElement>('summary')?.focus()
  if (details) details.open = false
}

function StageDisclosure({
  children,
  className,
  detailsRef,
  label,
  onClose,
  title,
  trigger,
}: {
  children: ReactNode
  className: string
  detailsRef?: RefObject<HTMLDetailsElement | null>
  label: string
  onClose?: () => void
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
      onToggle={(event) => {
        if (!event.currentTarget.open) onClose?.()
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
      <div aria-label='Skins' className='sprite-stage-menu sprite-skin-options' role='group'>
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

function BackgroundChip({value}: {value: string | null}) {
  return (
    <span
      aria-hidden='true'
      className='sprite-background-chip'
      data-default={value === null || undefined}
      style={value ? {background: value} : undefined}
    />
  )
}

function hexToHsb(hex: string): HsbColor {
  const red = Number.parseInt(hex.slice(1, 3), 16)
  const green = Number.parseInt(hex.slice(3, 5), 16)
  const blue = Number.parseInt(hex.slice(5, 7), 16)
  const max = Math.max(red, green, blue)
  const delta = max - Math.min(red, green, blue)
  const brightness = (max / 255) * 100
  if (delta === 0) return {hue: 0, saturation: 0, brightness}

  let sector: number
  if (max === red) sector = (green - blue) / delta
  else if (max === green) sector = 2 + (blue - red) / delta
  else sector = 4 + (red - green) / delta

  return {hue: (sector * 60 + 360) % 360, saturation: (delta / max) * 100, brightness}
}

function hsbToHex({hue, saturation, brightness}: HsbColor): string {
  const value = (brightness / 100) * 255
  const chroma = (saturation / 100) * value
  // The three RGB channels share the same hue ramp, offset by 120 degrees.
  const channels = [5, 3, 1].map((offset) => {
    const sector = (offset + hue / 60) % 6
    const mix = Math.max(0, Math.min(sector, 4 - sector, 1))
    return Math.round(value - chroma * mix)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}

function SpriteCustomBackground({
  color,
  id,
  onChange,
}: {
  color: string
  id: string
  onChange: (color: string) => void
}) {
  const [hexDraft, setHexDraft] = useState<string>()
  // Keep the selected hue and saturation when the displayed color becomes gray or black.
  const [hsb, setHsb] = useState(() => hexToHsb(color))
  const saturatedColor = hsbToHex({...hsb, saturation: 100, brightness: 100})
  const brightestColor = hsbToHex({...hsb, brightness: 100})
  const tracks = {
    hue: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
    saturation: `linear-gradient(to right, #fff, ${saturatedColor})`,
    brightness: `linear-gradient(to right, #000, ${brightestColor})`,
  }

  return (
    <div className='sprite-custom-background' id={id}>
      <label>
        Hex
        <input
          aria-label='Hex color'
          autoCapitalize='off'
          autoComplete='off'
          className='ui-compact-control ui-compact-control--field'
          onBlur={() => {
            setHexDraft(undefined)
          }}
          onChange={(event) => {
            const text = event.target.value
            const match = /^#?([0-9a-f]{6})$/i.exec(text.trim())
            setHexDraft(text)
            if (match) {
              const nextColor = `#${match[1].toLowerCase()}`
              setHsb(hexToHsb(nextColor))
              onChange(nextColor)
            }
          }}
          spellCheck={false}
          type='text'
          value={hexDraft ?? color}
        />
      </label>
      {HSB_SLIDERS.map(({channel, label, max, unit}) => {
        const value = Math.round(hsb[channel])
        return (
          <label key={channel}>
            {label}
            <input
              aria-valuetext={`${String(value)}${unit}`}
              max={max}
              min={0}
              onChange={(event) => {
                const next = {...hsb, [channel]: event.target.valueAsNumber}
                setHexDraft(undefined)
                setHsb(next)
                onChange(hsbToHex(next))
              }}
              style={{'--sprite-color-track': tracks[channel]} as CSSProperties}
              type='range'
              value={value}
            />
          </label>
        )
      })}
    </div>
  )
}

export function SpriteBackgroundControl({
  onChange,
  value,
}: {
  onChange: (background: string | null) => void
  value: string | null
}) {
  const [isEditing, setIsEditing] = useState(false)
  const editorId = useId()
  const preset = SPRITE_BACKGROUNDS.find((entry) => entry.value === value)
  const label = preset?.label ?? 'Custom'
  const customColor = value ?? CUSTOM_BACKGROUND_SEED

  return (
    <StageDisclosure
      className='sprite-background-control'
      label={`Background (${label})`}
      onClose={() => {
        setIsEditing(false)
      }}
      title='Change background'
      trigger={<BackgroundChip value={value} />}
    >
      <div
        aria-label='Backgrounds'
        className='sprite-stage-menu'
        data-editing={isEditing || undefined}
        role='group'
      >
        {!isEditing &&
          SPRITE_BACKGROUNDS.map((entry) => (
            <button
              aria-pressed={entry.value === value}
              className='ui-compact-control ui-compact-control--pressed sprite-background-option'
              key={entry.label}
              onClick={() => {
                onChange(entry.value)
              }}
              type='button'
            >
              <BackgroundChip value={entry.value} />
              {entry.label}
            </button>
          ))}
        <button
          aria-controls={isEditing ? editorId : undefined}
          aria-expanded={isEditing}
          className='ui-compact-control ui-compact-control--pressed sprite-background-option sprite-background-custom'
          data-active={(!preset && !isEditing) || undefined}
          onClick={() => {
            setIsEditing((previous) => !previous)
          }}
          type='button'
        >
          <BackgroundChip value={customColor} />
          {isEditing ? 'Back to presets' : 'Custom color'}
        </button>
        {isEditing ? (
          <SpriteCustomBackground color={customColor} id={editorId} onChange={onChange} />
        ) : null}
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

export function SpriteTouchMoveControl({
  active,
  onToggle,
  ready,
  zoom,
}: {
  active: boolean
  onToggle: () => void
  ready: boolean
  zoom: number
}) {
  const Icon = active ? FaCheck : FaArrowsUpDownLeftRight
  return (
    <button
      aria-pressed={active}
      className='ui-compact-control ui-compact-control--pressed sprite-touch-move'
      disabled={!ready}
      hidden={zoom > 1}
      onClick={onToggle}
      title='Drag the sprite with one finger'
      type='button'
    >
      <Icon aria-hidden='true' />
      Move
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
