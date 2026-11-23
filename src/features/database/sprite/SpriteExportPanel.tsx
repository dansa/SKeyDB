import {useEffect, useId, useState, useSyncExternalStore} from 'react'

import {checkWebpEncoding} from './runtime/sprite-export'
import {
  getSpriteExportDimensions,
  MAX_SPRITE_EXPORT_LONG_EDGE,
  MAX_SPRITE_LOOP_SECONDS,
  type SpriteExportFormat,
  type SpriteExportSize,
  type SpriteFrameRate,
  type SpriteRenderer,
} from './sprite-rig'
import {SpriteSelect} from './SpriteSelect'
import {useSpriteExport} from './useSpriteExport'

const FORMATS = [
  {value: 'png', label: 'PNG snapshot'},
  {value: 'apng', label: 'APNG loop'},
  {value: 'webp', label: 'WebP loop'},
  {value: 'webm', label: 'WebM video'},
] as const
const FORMAT_NAMES = {png: 'PNG', apng: 'APNG', webp: 'WebP', webm: 'WebM'}
const SIZES = [256, 512, 1024, MAX_SPRITE_EXPORT_LONG_EDGE]
const FRAME_RATES = [12, 24, 30] as const
const ACTION_CLASS = 'ui-compact-control ui-compact-control--pressed'
const subscribeInactive = () => () => undefined

function formatExportDimensions({width, height}: SpriteExportSize) {
  return `${String(width)} × ${String(height)} px`
}

function useWebpEncoding(active: boolean) {
  const [supported, setSupported] = useState(false)
  useEffect(() => {
    if (!active) return
    let current = true
    void checkWebpEncoding().then((result) => {
      if (current) setSupported(result)
    })
    return () => {
      current = false
    }
  }, [active])
  return supported
}

function SpriteExportSizeField({
  dimensions,
  disabled,
  onChange,
  value,
}: {
  dimensions: SpriteExportSize | undefined
  disabled: boolean
  onChange: (size: number) => void
  value: number
}) {
  const hintId = useId()
  return (
    <div className='sprite-export-size'>
      <label className='sprite-field'>
        <span>Long edge</span>
        <SpriteSelect
          aria-describedby={hintId}
          disabled={disabled}
          value={value}
          onChange={(event) => {
            onChange(Number(event.target.value))
          }}
        >
          <option value={0}>Recommended</option>
          {SIZES.map((limit) => (
            <option key={limit} value={limit}>
              {limit} px
            </option>
          ))}
        </SpriteSelect>
      </label>
      <p className='sprite-muted sprite-hint' id={hintId}>
        {dimensions
          ? formatExportDimensions(dimensions)
          : 'Size available when the scene is ready.'}
      </p>
    </div>
  )
}

function SpriteExportActions({
  disabled,
  isLoop,
  onStart,
  task: {cancel, isExporting, progress, result, status},
}: {
  disabled: boolean
  isLoop: boolean
  onStart: () => void
  task: ReturnType<typeof useSpriteExport>
}) {
  return (
    <>
      <div className='sprite-export-actions'>
        <button
          className={ACTION_CLASS}
          disabled={disabled || isExporting}
          onClick={onStart}
          type='button'
        >
          {isLoop ? 'Export loop' : 'Export snapshot'}
        </button>
        {progress !== undefined ? (
          <progress
            aria-label='Export progress'
            className='sprite-export-progress'
            max={1}
            value={progress}
          />
        ) : null}
        {isExporting ? (
          <button className={ACTION_CLASS} onClick={cancel} type='button'>
            Cancel export
          </button>
        ) : null}
        {result ? (
          <a className={ACTION_CLASS} download={result.filename} href={result.url}>
            Download {FORMAT_NAMES[result.format]}
          </a>
        ) : null}
      </div>
      <p className='sprite-muted sprite-hint' role='status'>
        {result
          ? `${FORMAT_NAMES[result.format]} ready · ${formatExportDimensions(result.dimensions)}`
          : status}
      </p>
    </>
  )
}

export function SpriteExportPanel({
  active,
  background,
  duration,
  filename,
  renderer,
}: {
  active: boolean
  background: string | null
  duration: number
  filename: string
  renderer: SpriteRenderer
}) {
  const [format, setFormat] = useState<SpriteExportFormat>('png')
  const [size, setSize] = useState(0)
  const [frameRate, setFrameRate] = useState<SpriteFrameRate>(24)
  const [transparent, setTransparent] = useState(true)
  const supportsWebp = useWebpEncoding(active)
  const spriteExport = useSpriteExport(renderer, filename)
  const recommendedSize = useSyncExternalStore(
    active ? renderer.subscribeExportSize : subscribeInactive,
    renderer.readExportSize,
  )
  const dimensions = recommendedSize ? getSpriteExportDimensions(recommendedSize, size) : undefined
  const isLoop = format !== 'png'
  const loopTooLong = isLoop && duration > MAX_SPRITE_LOOP_SECONDS
  const allowsTransparency = format !== 'webm'

  function startExport() {
    if (!dimensions) return
    const solidBackground =
      background ??
      getComputedStyle(document.documentElement).getPropertyValue('--ui-art-well').trim()
    void spriteExport.run(
      format,
      {
        longEdge: size,
        background: transparent && allowsTransparency ? null : solidBackground || '#0a0a10',
      },
      frameRate,
      dimensions,
    )
  }

  return (
    <>
      <label className='sprite-field'>
        <span>Format</span>
        <SpriteSelect
          disabled={spriteExport.isExporting}
          value={format}
          onChange={(event) => {
            const selected = FORMATS.find((item) => item.value === event.target.value)
            if (selected) setFormat(selected.value)
          }}
        >
          {FORMATS.filter(
            (item) =>
              (item.value !== 'webp' || supportsWebp) &&
              (item.value !== 'webm' || renderer.canRecordWebm),
          ).map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SpriteSelect>
      </label>
      <div className='sprite-export-settings' data-loop={isLoop || undefined}>
        <SpriteExportSizeField
          dimensions={dimensions}
          disabled={spriteExport.isExporting}
          onChange={setSize}
          value={size}
        />
        {isLoop ? (
          <label className='sprite-field'>
            <span>{format === 'webm' ? 'Target fps' : 'Frame rate'}</span>
            <SpriteSelect
              disabled={spriteExport.isExporting}
              value={frameRate}
              onChange={(event) => {
                const selected = FRAME_RATES.find((rate) => rate === Number(event.target.value))
                if (selected) setFrameRate(selected)
              }}
            >
              {FRAME_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate} fps
                </option>
              ))}
            </SpriteSelect>
          </label>
        ) : null}
      </div>
      {allowsTransparency ? (
        <label className='sprite-check'>
          <input
            checked={transparent}
            disabled={spriteExport.isExporting}
            onChange={(event) => {
              setTransparent(event.target.checked)
            }}
            type='checkbox'
          />
          <span>Transparent background</span>
        </label>
      ) : null}
      <SpriteExportActions
        disabled={!dimensions || loopTooLong || (isLoop && duration <= 0)}
        isLoop={isLoop}
        onStart={startExport}
        task={spriteExport}
      />
      {loopTooLong ? (
        <p className='sprite-muted sprite-hint'>
          Loops support clips up to {MAX_SPRITE_LOOP_SECONDS} seconds.
        </p>
      ) : null}
      <a
        className='sprite-muted sprite-hint underline'
        href={`${import.meta.env.BASE_URL}licenses/spine-runtimes-4.1.23.txt`}
      >
        Spine Runtimes license
      </a>
    </>
  )
}
