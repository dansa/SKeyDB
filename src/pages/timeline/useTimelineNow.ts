import {useEffect, useState} from 'react'

const TICK_INTERVAL_MS = 60_000

export function useTimelineNow(): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>

    function scheduleTick() {
      const delay = TICK_INTERVAL_MS - (Date.now() % TICK_INTERVAL_MS)
      timeout = setTimeout(() => {
        setNow(new Date())
        scheduleTick()
      }, delay)
    }

    scheduleTick()

    return () => {
      clearTimeout(timeout)
    }
  }, [])

  return now
}
