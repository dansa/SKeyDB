import {useEffect, useRef, useState} from 'react'

import type {SpriteExportOptions, SpriteRenderer} from './sprite-rig'

type Format = 'png' | 'webm'

interface SpriteExportResult {
  url: string
  filename: string
}

export function useSpriteExport(renderer: SpriteRenderer, filename: string) {
  const active = useRef<AbortController>(undefined)
  const download = useRef<SpriteExportResult>(undefined)
  const [result, setResult] = useState<SpriteExportResult>()
  const [status, setStatus] = useState('')

  function revokeDownload() {
    if (download.current) URL.revokeObjectURL(download.current.url)
    download.current = undefined
  }

  useEffect(
    () => () => {
      active.current?.abort()
      revokeDownload()
    },
    [],
  )

  async function run(format: Format, options: SpriteExportOptions) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setStatus(format === 'webm' ? 'Recording one loop…' : 'Capturing frame…')
    revokeDownload()
    setResult(undefined)
    try {
      const blob =
        format === 'webm'
          ? await renderer.record(options, controller.signal)
          : await renderer.snapshot(options)
      if (controller.signal.aborted) return
      const next = {
        url: URL.createObjectURL(blob),
        filename: `${filename.replace(/[^a-zA-Z0-9_-]/g, '-')}.${format}`,
      }
      download.current = next
      setResult(next)
      setStatus(format === 'webm' ? 'Video ready.' : 'PNG ready.')
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus(
          error instanceof DOMException && error.name === 'AbortError'
            ? 'Export cancelled.'
            : 'Couldn’t export the sprite. Try again.',
        )
      }
    } finally {
      if (active.current === controller) active.current = undefined
    }
  }

  function cancel() {
    active.current?.abort()
    active.current = undefined
    setStatus('Export cancelled.')
  }

  return {
    cancel,
    result,
    run,
    status,
    isExporting: status === 'Recording one loop…' || status === 'Capturing frame…',
  }
}
