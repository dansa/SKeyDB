import {useEffect, useId, useState, useSyncExternalStore} from 'react'

import {checkWebpEncoding} from './runtime/sprite-export'
import {
  getSpriteExportDimensions,
  MAX_SPRITE_EXPORT_LONG_EDGE,
  MAX_SPRITE_LOOP_SECONDS,
  type SpriteExportFormat,
  type SpriteExportSize,
  type SpriteExportState,
  type SpriteFrameRate,
  type SpriteRenderer,
} from './sprite-rig'
import {SpriteSelect} from './SpriteSelect'
import {useSpriteExport, type SpriteExportRequest, type SpriteExportResult} from './useSpriteExport'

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

function resolveExportBackground(background: string | null, transparent: boolean) {
  if (transparent) return null
  const matte =
    background ??
    getComputedStyle(document.documentElement).getPropertyValue('--ui-art-well').trim()
  return matte || '#0a0a10'
}

function getSpriteExportRequest({
  background,
  exportState,
  filename,
  format,
  frameRate,
  size,
  transparent,
}: {
  background: string | null
  exportState: SpriteExportState | undefined
  filename: string
  format: SpriteExportFormat
  frameRate: SpriteFrameRate
  size: number
  transparent: boolean
}): (SpriteExportRequest & {canSaveAgain: boolean}) | undefined {
  if (!exportState) return
  const isLoop = format !== 'png'
  const dimensions = getSpriteExportDimensions(exportState.recommendedSize, size)
  const options = {
    longEdge: size,
    background: resolveExportBackground(background, format !== 'webm' && transparent),
  }
  const key = JSON.stringify([
    format,
    options,
    isLoop && frameRate,
    isLoop && exportState.speed,
    filename,
    exportState.sceneKey,
    isLoop ? null : exportState.pausedTime,
    dimensions,
  ])
  return {
    format,
    frameRate,
    speed: exportState.speed,
    dimensions,
    options,
    key,
    canSaveAgain: isLoop || exportState.pausedTime !== null,
  }
}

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

function SpriteExportFormatField({
  canRecordWebm,
  disabled,
  onChange,
  supportsWebp,
  value,
}: {
  canRecordWebm: boolean
  disabled: boolean
  onChange: (format: SpriteExportFormat) => void
  supportsWebp: boolean
  value: SpriteExportFormat
}) {
  const formats = FORMATS.filter(
    (item) => (item.value !== 'webp' || supportsWebp) && (item.value !== 'webm' || canRecordWebm),
  )
  return (
    <label className='sprite-field'>
      <span>Format</span>
      <SpriteSelect
        disabled={disabled}
        value={value}
        onChange={(event) => {
          const selected = formats.find((item) => item.value === event.target.value)
          if (selected) onChange(selected.value)
        }}
      >
        {formats.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </SpriteSelect>
    </label>
  )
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
          <option value={0}>Native</option>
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
  canSaveAgain,
  disabled,
  format,
  onStart,
  result,
  task: {cancel, isExporting, progress, status},
}: {
  canSaveAgain: boolean
  disabled: boolean
  format: SpriteExportFormat
  onStart: () => void
  result: SpriteExportResult | undefined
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
          {isExporting ? 'Exporting…' : `Download ${FORMAT_NAMES[format]}`}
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
      </div>
      <p className='sprite-muted sprite-hint' role='status'>
        {result
          ? `${FORMAT_NAMES[result.format]} downloaded · ${formatExportDimensions(result.dimensions)}`
          : status}
      </p>
      {result && canSaveAgain ? (
        <a
          className='sprite-hint sprite-hint-link sprite-export-again'
          download={result.filename}
          href={result.url}
        >
          Save again
        </a>
      ) : null}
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
  const exportState = useSyncExternalStore(
    active ? renderer.subscribeExportState : subscribeInactive,
    renderer.readExportState,
  )
  const isLoop = format !== 'png'
  const speed = exportState?.speed ?? 1
  const loopDuration = duration / speed
  const loopTooLong = isLoop && loopDuration > MAX_SPRITE_LOOP_SECONDS
  const allowsTransparency = format !== 'webm'
  const request = getSpriteExportRequest({
    background,
    exportState,
    filename,
    format,
    frameRate,
    size,
    transparent,
  })
  const result = spriteExport.result?.key === request?.key ? spriteExport.result : undefined

  function startExport() {
    if (request) void spriteExport.run(request)
  }

  return (
    <>
      <SpriteExportFormatField
        canRecordWebm={renderer.canRecordWebm}
        disabled={spriteExport.isExporting}
        onChange={setFormat}
        supportsWebp={supportsWebp}
        value={format}
      />
      <div className='sprite-export-settings' data-loop={isLoop || undefined}>
        <SpriteExportSizeField
          dimensions={request?.dimensions}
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
      {isLoop ? (
        <p className='sprite-muted sprite-hint'>Uses the selected playback speed ({speed}×).</p>
      ) : null}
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
        canSaveAgain={request?.canSaveAgain ?? false}
        disabled={!request || loopTooLong || (isLoop && loopDuration <= 0)}
        format={format}
        onStart={startExport}
        result={result}
        task={spriteExport}
      />
      {loopTooLong ? (
        <p className='sprite-muted sprite-hint'>
          Loops can be up to {MAX_SPRITE_LOOP_SECONDS} seconds at the selected speed.
        </p>
      ) : null}
    </>
  )
}
