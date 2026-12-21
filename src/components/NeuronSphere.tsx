import { useEffect, useRef } from 'react'

export interface SphereNode { id: string; label: string; branch: string; detail: string; weight?: number }
export type SphereShape = 'sphere' | 'helix' | 'orbit'

export default function NeuronSphere({ nodes, selected, shape, onSelect }: {
  nodes: SphereNode[]; selected: string; shape: SphereShape; onSelect: (n: SphereNode) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef({ nodes, selected, shape })
  stateRef.current = { nodes, selected, shape }
  const onSelectRef = useRef(onSelect); onSelectRef.current = onSelect

  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext('2d')!
    let W = 0, H = 0, raf = 0, t = 0, rotX = 0.45, rotY = 0, zoom = 1
    let dragging = false, lastX = 0, lastY = 0, moved = 0, hoverId = ''
    type Pt = { n: SphereNode | null; x: number; y: number; z: number; s: number; sx: number; sy: number }
    let pts: Pt[] = []
    const resize = () => {
      const r = cv.parentElement!.getBoundingClientRect()
      W = cv.width = r.width * devicePixelRatio; H = cv.height = r.height * devicePixelRatio
    }
    resize(); addEventListener('resize', resize)
    const pos = (i: number, total: number, shape: SphereShape) => {
      if (shape === 'helix') {
        const a = i * 0.55, y = total > 1 ? (i / (total - 1)) * 1.7 - 0.85 : 0
        return { x: Math.cos(a) * 0.62, y, z: Math.sin(a) * 0.62 }
      }
      if (shape === 'orbit') {
        const ring = i % 3, a = (i / total) * Math.PI * 2 * 3, r = 0.45 + ring * 0.28
        return { x: Math.cos(a) * r, y: (ring - 1) * 0.34 + Math.sin(a * 2) * 0.06, z: Math.sin(a) * r }
      }
      const th = Math.acos(1 - 2 * (i + 0.5) / total), ph = Math.PI * (1 + Math.sqrt(5)) * i
      return { x: Math.sin(th) * Math.cos(ph), y: Math.cos(th), z: Math.sin(th) * Math.sin(ph) }
    }
    const frame = () => {
      t += dragging ? 0 : 0.0028
      const { nodes: N, selected: sel, shape: sh } = stateRef.current
      const total = N.length + 42
      ctx.clearRect(0, 0, W, H)
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.42 * zoom
      const ry = rotY + t, rx = rotX
      pts = []
      for (let i = 0; i < total; i++) {
        const p = pos(i, total, sh)
        const x1 = p.x * Math.cos(ry) + p.z * Math.sin(ry), z1 = -p.x * Math.sin(ry) + p.z * Math.cos(ry)
        const y2 = p.y * Math.cos(rx) - z1 * Math.sin(rx), z2 = p.y * Math.sin(rx) + z1 * Math.cos(rx)
        const s = 1 / (1.65 - z2 * 0.5)
        const namedIdx = N.length ? Math.floor(i * N.length / total) : -1
        const isNamedSlot = N.length > 0 && Math.floor((i + 1) * N.length / total) > namedIdx
        pts.push({ n: isNamedSlot && namedIdx < N.length ? N[namedIdx] : null, x: x1, y: y2, z: z2, s, sx: cx + x1 * R * s, sy: cy + y2 * R * s })
      }
      const selBranch = N.find(n => n.id === sel)?.branch
      ctx.lineWidth = devicePixelRatio * 0.7
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], d = Math.hypot(a.sx - b.sx, a.sy - b.sy)
        const linked = a.n && b.n && a.n.branch === b.n.branch
        const hot = linked && a.n!.branch === selBranch
        if (d < R * (linked ? 0.85 : 0.4)) {
          ctx.strokeStyle = hot ? `rgba(239,83,80,${0.5 * (a.z * 0.5 + 0.8)})`
            : `rgba(242,242,242,${(1 - d / (R * 0.42)) * 0.14 * (a.z * 0.5 + 0.7)})`
          ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke()
        }
      }
      ;[...pts].sort((a, b) => a.z - b.z).forEach(p => {
        const isSel = p.n?.id === sel, isHover = p.n?.id === hoverId
        const inBranch = p.n && selBranch && p.n.branch === selBranch
        const r = (p.n ? (isSel ? 7.5 : isHover ? 6.5 : 3.6 + (p.n.weight || 1) * 1.6) : 1.8) * p.s * devicePixelRatio
        if (isSel) { ctx.strokeStyle = 'rgba(239,83,80,.9)'; ctx.lineWidth = 1.4 * devicePixelRatio
          ctx.beginPath(); ctx.arc(p.sx, p.sy, r + 7 * devicePixelRatio, 0, 7); ctx.stroke() }
        ctx.fillStyle = p.n ? (isSel || inBranch ? '#ef5350' : 'rgba(242,242,242,.92)') : 'rgba(242,242,242,.55)'
        ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, 7); ctx.fill()
        if (p.n && (p.z > -0.15 || isSel || isHover || (p.n.weight || 0) >= 2)) {
          ctx.font = `${(isSel ? 12.5 : 11) * devicePixelRatio}px 'JetBrains Mono Variable', monospace`
          ctx.fillStyle = isSel ? '#fff' : 'rgba(242,242,242,.85)'
          ctx.fillText(p.n.label, p.sx + 10 * devicePixelRatio, p.sy + 4 * devicePixelRatio)
        }
      })
      raf = requestAnimationFrame(frame)
    }
    frame()
    const pick = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      const x = (e.clientX - r.left) * devicePixelRatio, y = (e.clientY - r.top) * devicePixelRatio
      let best: Pt | null = null, bd = 26 * devicePixelRatio
      pts.filter(p => p.n).forEach(p => { const d = Math.hypot(p.sx - x, p.sy - y); if (d < bd) { bd = d; best = p } })
      return best as Pt | null
    }
    const down = (e: PointerEvent) => { dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY; moved += Math.abs(dx) + Math.abs(dy)
        rotY += dx * 0.006; rotX = Math.max(-1.2, Math.min(1.2, rotX + dy * 0.005)); lastX = e.clientX; lastY = e.clientY
      } else { hoverId = pick(e)?.n?.id || ''; cv.style.cursor = hoverId ? 'pointer' : 'grab' }
    }
    const up = (e: PointerEvent) => {
      dragging = false
      if (moved < 6) { const p = pick(e); if (p?.n) onSelectRef.current(p.n) }
    }
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.max(0.65, Math.min(1.7, zoom - e.deltaY * 0.001)) }
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up); cv.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize)
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up); cv.removeEventListener('wheel', wheel) }
  }, [])
  return <canvas ref={ref} className="absolute inset-0 h-full w-full touch-none" aria-label="Interactive neural sphere. Drag to rotate, scroll to zoom, click a node to select its branch." />
}
