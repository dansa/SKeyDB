import {useEffect, useRef, useState} from 'react'

import type {
  SpriteExportFormat,
  SpriteExportOptions,
  SpriteExportSize,
  SpriteFrameRate,
  SpriteRenderer,
} from './sprite-rig'

export interface SpriteExportResult {
  dimensions: SpriteExportSize
  format: SpriteExportFormat
  /** Identifies the settings and scene the file was rendered from. */
  key: string
  url: string
  filename: string
}

export interface SpriteExportRequest {
  format: SpriteExportFormat
  options: SpriteExportOptions
  frameRate: SpriteFrameRate
  speed: number
  dimensions: SpriteExportSize
  key: string
}

function saveFile({url, filename}: SpriteExportResult) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
}

export function useSpriteExport(renderer: SpriteRenderer, filename: string) {
  const active = useRef<AbortController>(undefined)
  const download = useRef<SpriteExportResult>(undefined)
  const [result, setResult] = useState<SpriteExportResult>()
  const [status, setStatus] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [progress, setProgress] = useState<number>()

  function revokeDownload() {
    if (download.current) URL.revokeObjectURL(download.current.url)
    download.current = undefined
  }

  useEffect(
    () => () => {
      const controller = active.current
      active.current = undefined
      controller?.abort()
      revokeDownload()
    },
    [],
  )

  async function run({format, options, frameRate, speed, dimensions, key}: SpriteExportRequest) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setIsExporting(true)
    setProgress(format === 'png' ? undefined : 0)
    setStatus(format === 'png' ? 'Capturing frame…' : 'Rendering loop…')
    revokeDownload()
    setResult(undefined)
    try {
      const blob =
        format === 'png'
          ? await renderer.snapshot(options)
          : await renderer.record(
              {...options, format, frameRate, speed, onProgress: setProgress},
              controller.signal,
            )
      if (controller.signal.aborted) return
      const next = {
        dimensions,
        format,
        key,
        url: URL.createObjectURL(blob),
        filename: `${filename.replace(/[^a-zA-Z0-9_-]/g, '-')}.${format}`,
      }
      download.current = next
      setResult(next)
      setStatus('')
      saveFile(next)
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus(
          error instanceof DOMException && error.name === 'AbortError'
            ? 'Export cancelled.'
            : format === 'png'
              ? 'Couldn’t export the sprite. Try again.'
              : 'Couldn’t export the loop. Try a smaller size or lower frame rate.',
        )
      }
    } finally {
      if (active.current === controller) {
        active.current = undefined
        setIsExporting(false)
        setProgress(undefined)
      }
    }
  }

  function cancel() {
    active.current?.abort()
    setStatus('Export cancelled.')
  }

  return {
    cancel,
    isExporting,
    progress,
    result,
    run,
    status,
  }
}
