import { useEffect, useRef } from 'react'

export interface SphereNode {
  id: string
  label: string
  branch: string
  detail: string
  weight?: number
  isHub?: boolean
  alert?: boolean
  metaKind?: 'memory' | 'prospect' | 'task' | 'approval' | 'milestone' | 'goal' | 'content' | 'agent' | 'agent-memory' | 'money'
  metaId?: string
}

export interface SphereEdge {
  from: string
  to: string
  kind?: 'hierarchy' | 'cross'
}

export type SphereShape = 'clusters' | 'sphere' | 'helix' | 'orbit'

interface Vec3 { x: number; y: number; z: number }

const BRANCH_ORDER = ['memory', 'video', 'prospects', 'tasks', 'agents', 'schedule', 'goals', 'money']

function computeTargets(nodes: SphereNode[], shape: SphereShape): Map<string, Vec3> {
  const out = new Map<string, Vec3>()
  const total = Math.max(1, nodes.length)

  if (shape === 'clusters') {
    const branches = [...new Set(nodes.map(n => n.branch))].sort(
      (a, b) => (BRANCH_ORDER.indexOf(a) === -1 ? 99 : BRANCH_ORDER.indexOf(a)) -
                (BRANCH_ORDER.indexOf(b) === -1 ? 99 : BRANCH_ORDER.indexOf(b)),
    )
    const centers = new Map<string, Vec3>()
    branches.forEach((branch, idx) => {
      const th = Math.acos(1 - (2 * (idx + 0.5)) / Math.max(1, branches.length))
      const ph = Math.PI * (1 + Math.sqrt(5)) * idx
      centers.set(branch, {
        x: Math.sin(th) * Math.cos(ph) * 0.72,
        y: Math.cos(th) * 0.62,
        z: Math.sin(th) * Math.sin(ph) * 0.72,
      })
    })
    const byBranch = new Map<string, SphereNode[]>()
    nodes.forEach(n => {
      const list = byBranch.get(n.branch) || []
      list.push(n)
      byBranch.set(n.branch, list)
    })
    byBranch.forEach((items, branch) => {
      const center = centers.get(branch) || { x: 0, y: 0, z: 0 }
      const children = items.filter(i => !i.isHub)
      items.filter(i => i.isHub).forEach(hub => out.set(hub.id, center))
      children.forEach((node, idx) => {
        const ringR = 0.16 + Math.min(0.28, Math.sqrt(idx + 1) * 0.055)
        const th = Math.acos(1 - (2 * (idx + 0.5)) / Math.max(1, children.length))
        const ph = Math.PI * (1 + Math.sqrt(5)) * idx
        out.set(node.id, {
          x: center.x + Math.sin(th) * Math.cos(ph) * ringR,
          y: center.y + Math.cos(th) * ringR * 0.9,
          z: center.z + Math.sin(th) * Math.sin(ph) * ringR,
        })
      })
    })
    return out
  }

  if (shape === 'helix') {
    nodes.forEach((n, i) => {
      const strand = n.isHub ? 0 : i % 2 === 0 ? 1 : -1
      const a = i * 0.42 + (strand < 0 ? Math.PI : 0)
      const y = total > 1 ? (i / (total - 1)) * 1.68 - 0.84 : 0
      const r = n.isHub ? 0.34 : 0.64
      out.set(n.id, { x: Math.cos(a) * r, y, z: Math.sin(a) * r })
    })
    return out
  }

  if (shape === 'orbit') {
    nodes.forEach((n, i) => {
      const ring = n.isHub ? 0 : (i % 3) + 1
      const a = (i / total) * Math.PI * 2 * 4
      const r = ring === 0 ? 0.32 : 0.44 + ring * 0.2
      out.set(n.id, {
        x: Math.cos(a) * r,
        y: (ring - 1.4) * 0.28 + Math.sin(a * 2) * 0.05,
        z: Math.sin(a) * r,
      })
    })
    return out
  }

  nodes.forEach((n, i) => {
    const th = Math.acos(1 - (2 * (i + 0.5)) / total)
    const ph = Math.PI * (1 + Math.sqrt(5)) * i
    const r = n.isHub ? 0.96 : 0.78 + (i % 5) * 0.04
    out.set(n.id, { x: Math.sin(th) * Math.cos(ph) * r, y: Math.cos(th) * r, z: Math.sin(th) * Math.sin(ph) * r })
  })
  return out
}

export default function NeuronSphere({
  nodes,
  edges,
  selectedId,
  shape,
  onSelect,
  compact = false,
}: {
  nodes: SphereNode[]
  edges: SphereEdge[]
  selectedId: string
  shape: SphereShape
  onSelect: (node: SphereNode) => void
  compact?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dataRef = useRef({ nodes, edges, selectedId, shape, compact })
  dataRef.current = { nodes, edges, selectedId, shape, compact }
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canvas.parentElement) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let dpr = 1
    let raf = 0
    let rotX = 0.32
    let rotY = 0
    let velX = 0
    let velY = reducedMotion ? 0 : 0.0018
    const baseZoom = compact ? 0.92 : 1
    const MIN_ZOOM = 0.35
    const MAX_ZOOM = 3.6
    const clampZoom = (value: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value))
    let zoom = baseZoom
    let targetZoom = zoom
    let dragging = false
    let moved = 0
    let lastX = 0
    let lastY = 0
    let hoverId = ''
    let time = 0

    const curPos = new Map<string, Vec3>()
    let lastShape: SphereShape = dataRef.current.shape
    let targets = computeTargets(dataRef.current.nodes, lastShape)

    type Projected = { node: SphereNode; sx: number; sy: number; z: number; scale: number; r: number }
    let projected: Projected[] = []

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (!rect) return
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = Math.max(1, Math.floor(rect.width * dpr))
      h = Math.max(1, Math.floor(rect.height * dpr))
      canvas.width = w
      canvas.height = h
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas.parentElement)

    const draw = () => {
      const { nodes: list, edges: edgeList, selectedId: selId, shape: curShape, compact: isCompact } = dataRef.current
      if (curShape !== lastShape || targets.size !== list.length) {
        lastShape = curShape
        targets = computeTargets(list, curShape)
      }

      if (!dragging) {
        rotY += velY
        rotX = Math.max(-1.25, Math.min(1.25, rotX + velX))
        velX *= 0.92
        const idleSpin = reducedMotion ? 0 : 0.0016
        velY += (idleSpin - velY) * 0.03
      }
      zoom += (targetZoom - zoom) * 0.12
      time += reducedMotion ? 0 : 0.014

      ctx.clearRect(0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const R = Math.min(w, h) * (isCompact ? 0.43 : 0.42) * zoom

      const glow = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R * 1.1)
      glow.addColorStop(0, 'rgba(230, 192, 128, 0.055)')
      glow.addColorStop(0.55, 'rgba(230, 192, 128, 0.014)')
      glow.addColorStop(1, 'rgba(9, 9, 13, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)

      const cosY = Math.cos(rotY)
      const sinY = Math.sin(rotY)
      const cosX = Math.cos(rotX)
      const sinX = Math.sin(rotX)

      const activeId = hoverId || selId
      const activeNode = list.find(n => n.id === activeId)
      const activeBranch = activeNode?.branch || ''
      const neighborIds = new Set<string>(activeId ? [activeId] : [])
      for (const e of edgeList) {
        if (e.from === activeId) neighborIds.add(e.to)
        if (e.to === activeId) neighborIds.add(e.from)
      }

      const byId = new Map<string, Projected>()
      projected = []
      const morphRate = reducedMotion ? 1 : 0.09

      for (const node of list) {
        const tgt = targets.get(node.id) || { x: 0, y: 0, z: 0 }
        let cur = curPos.get(node.id)
        if (!cur) {
          cur = { ...tgt }
          curPos.set(node.id, cur)
        } else {
          cur.x += (tgt.x - cur.x) * morphRate
          cur.y += (tgt.y - cur.y) * morphRate
          cur.z += (tgt.z - cur.z) * morphRate
        }
        const x1 = cur.x * cosY + cur.z * sinY
        const z1 = -cur.x * sinY + cur.z * cosY
        const y2 = cur.y * cosX - z1 * sinX
        const z2 = cur.y * sinX + z1 * cosX
        const scale = 1 / (1.85 - z2 * 0.55)
        const sx = cx + x1 * R * scale
        const sy = cy + y2 * R * scale
        const isSel = node.id === selId
        const isHover = node.id === hoverId
        const baseR = node.isHub ? 7.2 : 3.2 + (node.weight ?? 1) * 1.1
        const r = (isSel ? baseR + 2.2 : isHover ? baseR + 1.5 : baseR) * scale * dpr
        const proj: Projected = { node, sx, sy, z: z2, scale, r }
        projected.push(proj)
        byId.set(node.id, proj)
      }

      for (const e of edgeList) {
        const a = byId.get(e.from)
        const b = byId.get(e.to)
        if (!a || !b) continue
        const isHot =
          e.from === activeId ||
          e.to === activeId ||
          (activeBranch && a.node.branch === activeBranch && b.node.branch === activeBranch)
        const avgZ = (a.z + b.z) * 0.5
        const depthAlpha = Math.max(0.12, Math.min(1, avgZ * 0.5 + 0.62))

        if (isHot) {
          ctx.strokeStyle =
            a.node.alert || b.node.alert
              ? `rgba(217, 75, 67, ${0.55 * depthAlpha})`
              : `rgba(230, 192, 128, ${0.52 * depthAlpha})`
          ctx.lineWidth = (e.kind === 'cross' ? 1.1 : 1.25) * dpr
        } else {
          ctx.strokeStyle = `rgba(244, 239, 230, ${(e.kind === 'cross' ? 0.09 : 0.065) * depthAlpha})`
          ctx.lineWidth = 0.7 * dpr
        }
        ctx.beginPath()
        ctx.moveTo(a.sx, a.sy)
        ctx.lineTo(b.sx, b.sy)
        ctx.stroke()

        if (isHot && !reducedMotion) {
          const p = (time * 0.45 + (e.from.length + e.to.length) * 0.13) % 1
          const px = a.sx + (b.sx - a.sx) * p
          const py = a.sy + (b.sy - a.sy) * p
          ctx.fillStyle = a.node.alert || b.node.alert ? 'rgba(217,75,67,0.9)' : 'rgba(230,192,128,0.95)'
          ctx.beginPath()
          ctx.arc(px, py, 1.8 * dpr, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      projected.sort((a, b) => a.z - b.z)
      const placedLabels: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
      const labelOverlaps = (x1: number, y1: number, x2: number, y2: number) =>
        placedLabels.some(b => x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1)

      for (const p of projected) {
        const isSel = p.node.id === selId
        const isHover = p.node.id === hoverId
        const inFocus =
          !activeBranch || isSel || isHover || neighborIds.has(p.node.id) || p.node.branch === activeBranch
        const depthFade = Math.max(0.24, Math.min(1, p.z * 0.55 + 0.68))
        const alpha = inFocus ? depthFade : depthFade * 0.24

        if ((isSel || isHover || p.node.isHub || p.node.alert) && inFocus) {
          const haloR = p.r * (isSel ? 3.2 : 2.3)
          const hGrad = ctx.createRadialGradient(p.sx, p.sy, p.r * 0.4, p.sx, p.sy, haloR)
          hGrad.addColorStop(
            0,
            p.node.alert ? `rgba(217, 75, 67, ${0.42 * alpha})` : `rgba(230, 192, 128, ${0.38 * alpha})`,
          )
          hGrad.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = hGrad
          ctx.beginPath()
          ctx.arc(p.sx, p.sy, haloR, 0, Math.PI * 2)
          ctx.fill()
        }

        if (isSel) {
          ctx.strokeStyle = 'rgba(230, 192, 128, 0.92)'
          ctx.lineWidth = 1.4 * dpr
          ctx.beginPath()
          ctx.arc(p.sx, p.sy, p.r + 5 * dpr, 0, Math.PI * 2)
          ctx.stroke()
        }
        const isAgentMemory = p.node.metaKind === 'agent-memory'
        ctx.fillStyle = p.node.alert
          ? `rgba(217, 75, 67, ${alpha})`
          : isSel || isHover || p.node.isHub || isAgentMemory
            ? `rgba(230, 192, 128, ${alpha})`
            : `rgba(244, 239, 230, ${alpha * 0.9})`
        ctx.beginPath()
        ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2)
        ctx.fill()

        const wantLabel =
          isSel || isHover || p.node.isHub || (!isCompact && neighborIds.has(p.node.id) && p.z > -0.1)
        if (!wantLabel) continue
        const fontSize = Math.round((isSel || isHover ? 11.5 : p.node.isHub ? 11 : 10) * dpr)
        ctx.font = `${p.node.isHub || isSel ? '600' : '500'} ${fontSize}px "JetBrains Mono Variable", monospace`
        const rawText = p.node.label.length > 26 ? `${p.node.label.slice(0, 25)}…` : p.node.label
        const tw = ctx.measureText(rawText).width
        const lx = p.sx + p.r + 7 * dpr
        const ly = p.sy + fontSize * 0.35
        const box = { x1: lx - 2 * dpr, y1: ly - fontSize, x2: lx + tw + 4 * dpr, y2: ly + 4 * dpr }

        if (!isSel && !isHover && labelOverlaps(box.x1, box.y1, box.x2, box.y2)) continue
        placedLabels.push(box)

        ctx.fillStyle = isSel || isHover
          ? 'rgba(244, 239, 230, 0.98)'
          : p.node.isHub || p.node.metaKind === 'agent-memory'
            ? `rgba(230, 192, 128, ${Math.max(0.55, alpha)})`
            : `rgba(244, 239, 230, ${alpha * 0.78})`
        ctx.fillText(rawText, lx, ly)
      }

      raf = window.requestAnimationFrame(draw)
    }

    raf = window.requestAnimationFrame(draw)

    const pick = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      const x = (e.clientX - rect.left) * dpr
      const y = (e.clientY - rect.top) * dpr
      let best: Projected | null = null
      let bestDist = 26 * dpr
      for (const p of projected) {
        const d = Math.hypot(p.sx - x, p.sy - y)
        if (d < bestDist) {
          bestDist = d
          best = p
        }
      }
      return best
    }

    const onDown = (e: PointerEvent) => {
      dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY; velX = 0; velY = 0
      canvas.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX; const dy = e.clientY - lastY
        moved += Math.abs(dx) + Math.abs(dy)
        rotY += dx * 0.0065
        rotX = Math.max(-1.25, Math.min(1.25, rotX + dy * 0.0055))
        velY = dx * 0.0022; velX = dy * 0.0018
        lastX = e.clientX; lastY = e.clientY
      } else {
        const hit = pick(e)
        hoverId = hit?.node.id || ''
        canvas.style.cursor = hit ? 'pointer' : 'grab'
      }
    }
    const onUp = (e: PointerEvent) => {
      dragging = false
      if (moved < 6) {
        const hit = pick(e)
        if (hit) onSelectRef.current(hit.node)
      }
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Exponential steps keep the zoom feeling the same at every scale.
      const factor = Math.exp(-e.deltaY * 0.0016)
      targetZoom = clampZoom(targetZoom * factor)
    }
    const onDoubleClick = () => {
      targetZoom = baseZoom
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        targetZoom = clampZoom(targetZoom * 1.2)
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        targetZoom = clampZoom(targetZoom / 1.2)
      } else if (e.key === '0') {
        e.preventDefault()
        targetZoom = baseZoom
      }
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('dblclick', onDoubleClick)
    canvas.addEventListener('keydown', onKeyDown)

    return () => {
      window.cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDoubleClick)
      canvas.removeEventListener('keydown', onKeyDown)
    }
  }, [compact])

  return (
    <canvas
      ref={canvasRef}
      tabIndex={0}
      className="absolute inset-0 h-full w-full touch-none outline-none"
      aria-label="Interactive MindPalace neural graph. Drag to rotate, scroll or use plus and minus to zoom, double-click or press 0 to reset, click any node to inspect."
    />
  )
}
