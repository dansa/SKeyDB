import {useEffect, useEffectEvent, useState, type RefObject} from 'react'

import type {SpriteModelSource} from './sprite-assets'
import type {SpriteEffectsStatus, SpritePlayback, SpriteRenderer, SpriteRig} from './sprite-rig'

export interface SpriteSession {
  renderer: SpriteRenderer
  rig: SpriteRig
}

function createPlaybackSource() {
  const listeners = new Set<() => void>()
  let playback: SpritePlayback = {time: 0, duration: 0, isPlaying: false, speed: 1}
  return {
    report: (next: SpritePlayback) => {
      playback = next
      for (const listener of listeners) listener()
    },
    read: () => playback,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type SpritePlaybackSource = ReturnType<typeof createPlaybackSource>

export function useSpriteRenderer(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  source: SpriteModelSource | undefined,
  onReady: (session: SpriteSession) => void,
  onError: () => void,
) {
  const [playback] = useState(createPlaybackSource)
  const [effectsStatus, setEffectsStatus] = useState<SpriteEffectsStatus>('idle')
  const reportError = useEffectEvent(onError)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !source) return
    const controller = new AbortController()
    let renderer: SpriteRenderer | undefined

    function failLoad() {
      if (!controller.signal.aborted) reportError()
    }

    void import('./runtime/create-sprite-renderer')
      .then(({createSpriteRenderer}) => {
        if (controller.signal.aborted) return
        const created = createSpriteRenderer(canvas, source, {
          onPlayback: playback.report,
          onEffectsStatus: setEffectsStatus,
          onError: failLoad,
        })
        renderer = created
        return created.ready.then((rig) => {
          if (!controller.signal.aborted) onReady({rig, renderer: created})
        })
      })
      .catch(failLoad)

    return () => {
      controller.abort()
      renderer?.dispose()
    }
  }, [canvasRef, onReady, playback, source])

  return {playback, effectsStatus}
}
