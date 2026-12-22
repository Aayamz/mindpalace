import { useEffect, useRef, useState } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches)
    setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

export function useSpotlight(containerRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const handleMove = (event: PointerEvent) => {
      const cards = el.querySelectorAll<HTMLElement>('.spotlight-card')
      cards.forEach(card => {
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`)
        card.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`)
      })
    }
    el.addEventListener('pointermove', handleMove)
    return () => el.removeEventListener('pointermove', handleMove)
  }, [containerRef])
}

export function useContextTrigger<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const timer = useRef<number | undefined>(undefined)
  const start = useRef({ x: 0, y: 0 })
  const moved = useRef(false)

  const fire = (x: number, y: number) => {
    ref.current?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }),
    )
  }

  return {
    ref,
    onKeyDown: (event: React.KeyboardEvent<T>) => {
      if (event.key === 'F10' && event.shiftKey) {
        event.preventDefault()
        const rect = ref.current?.getBoundingClientRect()
        if (rect) fire(rect.left + Math.min(rect.width / 2, 140), rect.top + 28)
      }
    },
    onPointerDown: (event: React.PointerEvent<T>) => {
      if (event.pointerType !== 'touch') return
      start.current = { x: event.clientX, y: event.clientY }
      moved.current = false
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (!moved.current) fire(start.current.x, start.current.y)
      }, 520)
    },
    onPointerMove: (event: React.PointerEvent<T>) => {
      if (event.pointerType !== 'touch') return
      if (Math.abs(event.clientX - start.current.x) > 8 || Math.abs(event.clientY - start.current.y) > 8) {
        moved.current = true
        window.clearTimeout(timer.current)
      }
    },
    onPointerUp: () => window.clearTimeout(timer.current),
    onPointerCancel: () => window.clearTimeout(timer.current),
  }
}
