import type { Coordinates } from '../types'
import type { MapMarker, Marker, Scene } from './canvas-renderer'

export interface Box { x:number; y:number; w:number; h:number }
export interface AirspaceLabel { text: string; point: Coordinates; color: string; priority: number }
export function overlaps(a:Box,b:Box) {
  return a.x < b.x+b.w+3 && a.x+a.w+3 > b.x && a.y < b.y+b.h+3 && a.y+a.h+3 > b.y
}
function placeGraphLabel(item: Marker, w:number, h:number, scene:Scene, placed:Box[], markerBoxes:Box[]) {
  const [x,y] = item.pointPx
  const gap = item.radius + 5
  const ring2 = gap + 15
  const offsets:Coordinates[] = [
    [gap,-gap-h/2],[-w-gap,-gap-h/2],[gap,gap-h/2],[-w-gap,gap-h/2],
    [gap,-h/2],[-w-gap,-h/2],[-w/2,-h-gap],[-w/2,gap],
    [ring2,-ring2-h/2],[-w-ring2,-ring2-h/2],[ring2,ring2-h/2],[-w-ring2,ring2-h/2],
    [-w/2,-h-ring2],[-w/2,ring2],
  ]
  if (item.offset) offsets.unshift(item.offset)
  return offsets.map(([dx,dy]) => ({x:x+dx,y:y+dy,w,h})).find(box =>
    box.x >= 4 && box.y >= 4 && box.x + w < scene.width - 52 && box.y + h < scene.height - 16 &&
    !placed.some(other => overlaps(box,other)) && !markerBoxes.some(other => overlaps(box,other)))
}
export const markerPriority = (kind: MapMarker['kind']) =>
  kind === 'risk' ? 4 : kind === 'choke' ? 3 : kind === 'warehouse' || kind === 'candidate' ? 2 : kind === 'hub' ? 1 : 0
export function drawLabels(ctx:CanvasRenderingContext2D, markers:Marker[], scene:Scene, airspaceLabels:AirspaceLabel[]) {
  const ordered = [...markers].reverse().filter(marker => !marker.count &&
    !(marker.hideLabel && !marker.selected && marker.id !== scene.hovered) &&
    (marker.kind !== 'node' || marker.selected || marker.id === scene.hovered || scene.view.zoom >= 3 && marker.node?.featured || scene.view.zoom >= 10))
    .sort((a,b) => Number(Boolean(b.selected || b.id === scene.hovered)) - Number(Boolean(a.selected || a.id === scene.hovered))
      || markerPriority(b.kind) - markerPriority(a.kind))
  const placed:Box[] = []
  const markerBoxes = markers.map(({pointPx:[x,y],radius}) => ({x:x-radius,y:y-radius,w:radius*2,h:radius*2}))
  ctx.textAlign = 'left'
  for (const marker of ordered.slice(0,110)) {
    const [x,y] = marker.pointPx
    const label = marker.short ?? marker.label
    const text = label.length > 38 ? label.slice(0,36)+'…' : label
    const isHub = marker.kind === 'hub'
    const isRisk = marker.kind === 'risk'
    const highlighted = Boolean(marker.selected || marker.id === scene.hovered)
    const focusNode = highlighted && !isRisk
    ctx.font = focusNode
      ? '700 12.5px system-ui, sans-serif'
      : isHub
        ? '500 11.5px system-ui, sans-serif'
        : isRisk
          ? '600 12.5px system-ui, sans-serif'
          : '600 12px system-ui, sans-serif'
    const padLeft = isRisk ? 12 : focusNode ? 8 : 5
    const padRight = focusNode ? 8 : 5
    const h = focusNode ? 22 : isHub ? 16 : isRisk ? 21 : 19
    const w = ctx.measureText(text).width + padLeft + padRight
    const box = placeGraphLabel(marker,w,h,scene,placed,markerBoxes)
    if (!box) continue
    marker.labelBox = box
    placed.push(box)
    const toneColor = marker.tone ? scene.tokens.tones[marker.tone] : scene.tokens.accent
    const target = [Math.max(box.x,Math.min(x,box.x+box.w)),Math.max(box.y,Math.min(y,box.y+box.h))] as Coordinates
    const distance = Math.hypot(target[0]-x,target[1]-y)
    if (distance > marker.radius) {
      ctx.beginPath()
      ctx.moveTo(x+(target[0]-x)*marker.radius/distance,y+(target[1]-y)*marker.radius/distance)
      ctx.lineTo(...target)
      ctx.lineWidth = focusNode ? 1.8 : isRisk ? 1 : .75
      ctx.strokeStyle = isRisk || focusNode ? toneColor : scene.tokens.mapLabel
      if (isHub && !focusNode) ctx.globalAlpha = .5
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    if (isRisk) {
      ctx.fillStyle = scene.tokens.glass
      ctx.beginPath()
      ctx.roundRect(box.x,box.y,box.w,box.h,5)
      ctx.fill()
      ctx.strokeStyle = toneColor
      ctx.lineWidth = highlighted ? 1.8 : 1.2
      ctx.stroke()
      ctx.fillStyle = toneColor
      ctx.fillRect(box.x + 4,box.y + 4,3,box.h - 8)
      ctx.fillStyle = scene.tokens.label
    } else if (focusNode) {
      ctx.fillStyle = toneColor
      ctx.beginPath()
      ctx.roundRect(box.x,box.y,box.w,box.h,6)
      ctx.fill()
      ctx.strokeStyle = scene.tokens.glass
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
    } else if (isHub) {
      ctx.globalAlpha = .72
      ctx.fillStyle = scene.tokens.glass
      ctx.fillRect(box.x,box.y,box.w,box.h)
      ctx.globalAlpha = 1
      ctx.fillStyle = scene.tokens.mapLabel
    } else {
      ctx.fillStyle = scene.tokens.glass
      ctx.fillRect(box.x,box.y,box.w,box.h)
      ctx.fillStyle = scene.tokens.label
    }
    ctx.textBaseline = 'middle'
    ctx.fillText(text,box.x + padLeft,box.y + box.h / 2 + 0.5)
    ctx.textBaseline = 'alphabetic'
  }
  ctx.font = '600 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  for (const item of [...airspaceLabels].sort((a,b) => b.priority - a.priority)) {
    const w = ctx.measureText(item.text).width + 8
    const h = 16
    const offsets = [0, -14, 14]
    const slot = offsets
      .map(dy => ({ x: item.point[0] - w / 2, y: item.point[1] + dy - 12, w, h, dy }))
      .find(box => box.x >= 4 && box.y >= 4 && box.x + w < scene.width - 52 && box.y + h < scene.height - 16
        && !placed.some(other => overlaps(box, other)))
    if (!slot) continue
    placed.push(slot)
    ctx.fillStyle = item.color
    ctx.fillText(item.text, item.point[0], item.point[1] + slot.dy)
  }
  return [...placed, ...markerBoxes]
}

export function visiblePolylineMidpoint(points: Coordinates[], width: number, height: number): { point: Coordinates; ux: number; uy: number; length: number } | undefined {
  const minX = 36, maxX = width - 64, minY = 24, maxY = height - 50
  const inside = ([x, y]: Coordinates) => x >= minX && x <= maxX && y >= minY && y <= maxY
  const visibleSegs: { a: Coordinates; b: Coordinates; len: number }[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    if (!inside(a) && !inside(b)) continue
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 0.5) continue
    // Clamp segment endpoints loosely into the viewport box when one end is outside.
    let t0 = 0, t1 = 1
    if (dx !== 0) {
      const tx1 = (minX - a[0]) / dx, tx2 = (maxX - a[0]) / dx
      t0 = Math.max(t0, Math.min(tx1, tx2))
      t1 = Math.min(t1, Math.max(tx1, tx2))
    }
    if (dy !== 0) {
      const ty1 = (minY - a[1]) / dy, ty2 = (maxY - a[1]) / dy
      t0 = Math.max(t0, Math.min(ty1, ty2))
      t1 = Math.min(t1, Math.max(ty1, ty2))
    }
    if (t1 <= t0) continue
    const ca: Coordinates = [a[0] + dx * t0, a[1] + dy * t0]
    const cb: Coordinates = [a[0] + dx * t1, a[1] + dy * t1]
    const clen = Math.hypot(cb[0] - ca[0], cb[1] - ca[1])
    if (clen < 0.5) continue
    visibleSegs.push({ a: ca, b: cb, len: clen })
    total += clen
  }
  if (total < 1) return undefined
  let target = total / 2
  for (const seg of visibleSegs) {
    if (target <= seg.len) {
      const t = target / seg.len
      return {
        point: [seg.a[0] + (seg.b[0] - seg.a[0]) * t, seg.a[1] + (seg.b[1] - seg.a[1]) * t],
        ux: (seg.b[0] - seg.a[0]) / seg.len,
        uy: (seg.b[1] - seg.a[1]) / seg.len,
        length: total,
      }
    }
    target -= seg.len
  }
  const last = visibleSegs[visibleSegs.length - 1]
  return {
    point: last.b,
    ux: (last.b[0] - last.a[0]) / last.len,
    uy: (last.b[1] - last.a[1]) / last.len,
    length: total,
  }
}

export function polylineMidpoint(points: Coordinates[]): { point: Coordinates; ux: number; uy: number; length: number } | undefined {
  if (points.length < 2) return undefined
  let total = 0
  const segs: number[] = []
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    segs.push(len)
    total += len
  }
  if (total < 1) return undefined
  let target = total / 2
  for (let i = 0; i < segs.length; i++) {
    const len = segs[i]
    if (target <= len && len > 0) {
      const t = target / len
      const [ax, ay] = points[i]
      const [bx, by] = points[i + 1]
      return {
        point: [ax + (bx - ax) * t, ay + (by - ay) * t],
        ux: (bx - ax) / len,
        uy: (by - ay) / len,
        length: total,
      }
    }
    target -= len
  }
  const last = points[points.length - 1]
  const prev = points[points.length - 2]
  const len = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1
  return { point: last, ux: (last[0] - prev[0]) / len, uy: (last[1] - prev[1]) / len, length: total }
}
