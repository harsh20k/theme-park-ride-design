/**
 * Per-book theme and procedural cover/spine art.
 *
 * Every book gets its own cloth colour (from a list of bookbinder's cloths), a
 * foil colour and one of twelve cover designs, all picked from the book's seed —
 * so a shelf reads like a real, mixed press list rather than one colour per topic.
 * About one book in five wears a printed paper dust jacket instead of stamped
 * cloth (four bolder, flatter designs); some have gilt or sprayed page edges and
 * a ribbon marker.
 *
 * Covers are drawn on 2D canvases and used as three.js textures — no image
 * downloads. Each cover also yields a foil mask (metalness / low roughness) so
 * foil motifs catch the light. Everything is drawn in logical units (a cover is
 * COVER_W wide) on a scaled context, so the same code makes the full-size art
 * and the small art used on the library shelves.
 */

import { LOGO_URL } from './covers'

export interface BookTheme {
  /** Page background and text colour while the book is open. */
  bg: string
  color: string
  /** Cloth colour. */
  base: string
  /** [cloth, dark cloth, warm accent, cool accent, foil, pale] */
  palette: string[]
  ink: string
  foil: string
  /** A second cloth, for quarter bindings, bands and chips. */
  second: string
  /** Pale cloth: type is printed in dark ink instead of stamped in foil. */
  light: boolean
  /** Cover design, see STYLE. */
  style: number
  /** Spine decoration: 0 none, 1 rules at head and tail, 2 title label, 3 raised bands. */
  bands: number
  /** Stamped cloth over boards, or a printed paper dust jacket. */
  binding: 'cloth' | 'jacket'
  /** Where the lettering sits on the front board, see LAYOUT. */
  layout: number
  /** Page edges: plain paper, gilt, or sprayed in `edgeColor`. */
  edges: 'plain' | 'gilt' | 'sprayed'
  edgeColor: string
  /** Colour of the ribbon marker, if the book has one. */
  ribbon: string | null
}

const PRESS_BG = '#201819'

/** Bookbinder's cloths. The last four are pale. */
export const CLOTHS = [
  '#7b1e28', // oxblood
  '#a8243a', // crimson
  '#c2532e', // terracotta
  '#c96a1f', // burnt orange
  '#c2901c', // mustard
  '#8f6a1a', // bronze
  '#667a22', // olive
  '#1f5d3a', // forest
  '#0f4a3c', // bottle green
  '#12845f', // emerald
  '#0f766e', // teal
  '#0e5a73', // petrol
  '#1f6fb5', // azure
  '#1d3fae', // cobalt
  '#1c2a5e', // navy
  '#3b2fa8', // indigo
  '#6a2bb0', // violet
  '#6b1d5a', // plum
  '#b51b5d', // magenta
  '#c44d73', // rose
  '#3d4a5c', // slate
  '#26262c', // charcoal
  '#5a3320', // chocolate
  '#8a3b2a', // rust
  '#e6dcc3', // cream
  '#b9c4a6', // sage
  '#d9b8a8', // blush
  '#a9c3d6', // powder blue
]
const DARK_CLOTHS = 24

export const STYLE = {
  marble: 0,
  rosette: 1,
  diagonals: 2,
  frame: 3,
  pinstripe: 4,
  quarter: 5,
  contours: 6,
  leaves: 7,
  scallops: 8,
  terrazzo: 9,
  bands: 10,
  stars: 11,
  // dust jackets
  block: 12,
  bigtype: 13,
  grid: 14,
  waves: 15,
} as const

/** Lettering layouts for the front board. */
export const LAYOUT = {
  /** Title at the foot, left; imprint under it. */
  foot: 0,
  /** Everything centred between two fine rules. */
  centred: 1,
  /** A pasted label in the upper third. */
  label: 2,
  /** Title at the head, left. */
  head: 3,
} as const

const JACKETS = [STYLE.block, STYLE.bigtype, STYLE.grid, STYLE.waves]
const RIBBONS = ['#a51e2d', '#d2a03c', '#20407a', '#e9dfc8', '#1c5a40']
/** Printed paper colour for light shapes and lettering on a dark jacket. */
const PAPER = '#f4ecd9'
const INK = '#241a1b'

function layoutsFor(style: number): number[] {
  switch (style) {
    case STYLE.rosette:
      return [LAYOUT.foot, LAYOUT.centred]
    case STYLE.frame:
      return [LAYOUT.centred, LAYOUT.label]
    case STYLE.quarter:
      return [LAYOUT.foot, LAYOUT.head]
    case STYLE.block:
    case STYLE.grid:
      return [LAYOUT.foot]
    case STYLE.bigtype:
    case STYLE.waves:
      return [LAYOUT.head]
    default:
      return [LAYOUT.foot, LAYOUT.label, LAYOUT.head]
  }
}

// Weighted: the quieter designs come up more often than the loud ones.
const STYLES_DARK = [0, 0, 1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11]
const STYLES_LIGHT = [1, 2, 3, 3, 4, 5, 6, 8, 11]
const FOILS = ['#e6c77a', '#e6c77a', '#e6c77a', '#efd9a0', '#d3d8de', '#dfa27a']
const FOILS_LIGHT = ['#a9822c', '#a9822c', '#a8623a', '#7d6a3a']
/** Designs busy enough that the lettering sits on a panel of dark cloth. */
const PANEL_DARK = new Set<number>([STYLE.marble, STYLE.leaves, STYLE.terrazzo, STYLE.bands])
/** Designs whose lines would cross the lettering: it sits on a panel of the plain cloth. */
const PANEL_CLOTH = new Set<number>([STYLE.diagonals, STYLE.pinstripe, STYLE.contours, STYLE.scallops, STYLE.stars])

/**
 * Theme for one book. `cloth` is an index into CLOTHS, or a hex colour for the
 * few books whose photographed cover fixes the colour.
 */
export function themeForBook(seed: number, cloth: number | string): BookTheme {
  const base = typeof cloth === 'string' ? cloth : CLOTHS[cloth % CLOTHS.length]
  const { h, s, l } = hexToHsl(base)
  const light = l > 0.62
  const a = seed >>> 3
  const b = seed >>> 9
  const c = seed >>> 15
  const foils = light ? FOILS_LIGHT : FOILS
  const foil = foils[a % foils.length]
  const styles = light ? STYLES_LIGHT : STYLES_DARK
  const fixed = typeof cloth === 'string'
  const jacket = !fixed && (seed >>> 11) % 9 < 2
  // A fixed colour means a photographed cover: keep the spine in that same plain cloth.
  const style = fixed ? STYLE.diagonals : jacket ? JACKETS[b % JACKETS.length] : styles[b % styles.length]
  const layouts = layoutsFor(style)
  const idx = typeof cloth === 'string' ? seed % DARK_CLOTHS : cloth
  let second = CLOTHS[(idx + 5 + (c % 11)) % DARK_CLOTHS]
  if (second === base) second = CLOTHS[(idx + 9) % DARK_CLOTHS]
  const e = (seed >>> 13) % 10
  const edges: BookTheme['edges'] = jacket ? (e === 0 ? 'sprayed' : 'plain') : e === 0 ? 'gilt' : e <= 2 ? 'sprayed' : 'plain'
  const palette = [
    base,
    light ? hslToHex(h, Math.min(0.5, s + 0.05), l - 0.16) : hslToHex(h, Math.min(0.75, s), Math.max(0.09, l * 0.6)),
    hslToHex((h + 28) % 360, Math.min(0.7, s + 0.15), light ? 0.5 : 0.6),
    hslToHex((h + 340) % 360, Math.min(0.6, Math.max(0.3, s)), light ? 0.42 : 0.5),
    foil,
    light ? hslToHex(h, 0.3, 0.3) : hslToHex(h, 0.2, 0.9),
  ]
  return {
    bg: hslToHex(h, Math.min(0.35, s * 0.6), 0.14),
    color: hslToHex(h, Math.min(0.5, s * 0.7), 0.82),
    base,
    palette,
    // Dark cloth is stamped in its foil; where the cloth is mid-toned, a paler foil keeps the title readable.
    ink: light ? INK : jacket ? PAPER : l > 0.4 ? '#fdf6e6' : lighten(foil),
    foil,
    second,
    light,
    style,
    bands: jacket ? 0 : (seed >>> 20) % 4,
    binding: jacket ? 'jacket' : 'cloth',
    layout: layouts[(seed >>> 23) % layouts.length],
    edges,
    edgeColor: edges === 'gilt' ? '#dcb862' : edges === 'sprayed' ? second : '#f1ebdc',
    ribbon: !jacket && (seed >>> 17) % 5 < 2 ? RIBBONS[(seed >>> 19) % RIBBONS.length] : null,
  }
}

// ---------------------------------------------------------------------------
// Cover art
// ---------------------------------------------------------------------------

export const COVER_W = 896
export const SPINE_W = 1792
const FONT = 'Newsreader, Georgia, serif'

export interface CoverArt {
  color: HTMLCanvasElement
  /** White where foil is; black elsewhere. */
  foil: HTMLCanvasElement
  /** Grain-only canvas (grey) for a roughness map. */
  rough: HTMLCanvasElement
  /** The same art before any text was added (used for the back board). */
  plain: CoverArt
}

export interface ArtOptions {
  /** Pixels per logical unit (1 = full size). */
  k?: number
  /** Colour only: skip the roughness map and the text-free copy (library shelves). */
  lite?: boolean
  /** The caller adds lettering and builds the roughness map itself afterwards. */
  noRough?: boolean
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

export function seedFrom(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

type Ctx = CanvasRenderingContext2D

/** A canvas whose context draws in logical units, k pixels each. */
function scaled(w: number, h: number, k: number): [HTMLCanvasElement, Ctx] {
  const c = makeCanvas(w * k, h * k)
  const ctx = c.getContext('2d')!
  ctx.setTransform(c.width / w, 0, 0, c.height / h, 0, 0)
  return [c, ctx]
}

/** Run `fn` in raw pixel space. */
function pixels(ctx: Ctx, fn: () => void) {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  fn()
  ctx.restore()
}

/** Stroke/fill the same shapes on the colour canvas (in `color`) and on the foil mask (in white). */
function foiled(ctx: Ctx, fctx: Ctx, color: string, fn: (c: Ctx) => void) {
  ctx.save()
  fctx.save()
  ctx.strokeStyle = ctx.fillStyle = color
  fctx.strokeStyle = fctx.fillStyle = '#fff'
  for (const c of [ctx, fctx]) {
    c.lineCap = 'round'
    c.lineJoin = 'round'
    fn(c)
  }
  ctx.restore()
  fctx.restore()
}

/**
 * Draw the board (or spine) for a theme: cloth, pattern, foil.
 * `part` 'spine' keeps to the plain base of the design so the lettering stays legible.
 */
export function drawArt(w: number, h: number, theme: BookTheme, seed: number, part: 'cover' | 'spine', opts: ArtOptions = {}): CoverArt {
  const k = opts.k ?? 1
  const [color, ctx] = scaled(w, h, k)
  const [foil, fctx] = scaled(w, h, k)
  fctx.fillStyle = '#000'
  fctx.fillRect(0, 0, w, h)
  const r = rng(seed)
  const p = theme.palette
  const style = theme.style
  const marbled = style === STYLE.marble
  const jacket = theme.binding === 'jacket'
  weaveOn = !opts.lite
  if (part === 'spine') {
    if (marbled) drawCombed(ctx, fctx, w, h, p, r)
    else if (jacket) paper(ctx, w, h, p[0])
    else cloth(ctx, w, h, style === STYLE.quarter ? theme.second : p[0])
  } else {
    switch (style) {
      case STYLE.block:
        drawBlock(ctx, w, h, theme, r)
        break
      case STYLE.bigtype:
        drawBigType(ctx, w, h, theme, r)
        break
      case STYLE.grid:
        drawGrid(ctx, w, h, theme, r)
        break
      case STYLE.waves:
        drawWaves(ctx, w, h, theme, r)
        break
      case STYLE.marble:
        drawCombed(ctx, fctx, w, h, p, r)
        break
      case STYLE.rosette:
        cloth(ctx, w, h, p[0])
        drawRosette(ctx, fctx, w, h, theme, r)
        break
      case STYLE.diagonals:
        cloth(ctx, w, h, p[0])
        drawDiagonals(ctx, fctx, w, h, theme, r)
        break
      case STYLE.frame:
        cloth(ctx, w, h, p[0])
        drawFrame(ctx, fctx, w, h, theme, r)
        break
      case STYLE.pinstripe:
        cloth(ctx, w, h, p[0])
        drawPinstripes(ctx, fctx, w, h, theme, r)
        break
      case STYLE.quarter:
        drawQuarter(ctx, fctx, w, h, theme, r)
        break
      case STYLE.contours:
        cloth(ctx, w, h, p[0])
        drawContours(ctx, fctx, w, h, theme, r)
        break
      case STYLE.leaves:
        cloth(ctx, w, h, p[0])
        drawLeaves(ctx, fctx, w, h, theme, r)
        break
      case STYLE.scallops:
        cloth(ctx, w, h, p[0])
        drawScallops(ctx, fctx, w, h, theme, r)
        break
      case STYLE.terrazzo:
        cloth(ctx, w, h, p[0])
        drawTerrazzo(ctx, fctx, w, h, theme, r)
        break
      case STYLE.bands:
        drawBands(ctx, fctx, w, h, theme, r)
        break
      default:
        cloth(ctx, w, h, p[0])
        drawStars(ctx, fctx, w, h, theme, r)
    }
  }
  grain(ctx, w, h, seed, jacket ? 7 : marbled ? 10 : 14)
  const rough = opts.lite || opts.noRough ? makeCanvas(1, 1) : roughness(foil, theme, seed)
  const art: CoverArt = { color, foil, rough, plain: null as unknown as CoverArt }
  art.plain = art
  return art
}

/**
 * One grey map used for both roughness and height (bump): cloth is rough and
 * woven, marbled and jacket paper are smoother and flat, and foil is smooth and
 * pressed a little into the surface, so stamped lettering catches the light at
 * its edges.
 */
function roughness(foil: HTMLCanvasElement, theme: BookTheme, seed: number): HTMLCanvasElement {
  const w = foil.width
  const h = foil.height
  const jacket = theme.binding === 'jacket'
  const marbled = theme.style === STYLE.marble
  const rough = makeCanvas(w, h)
  const rctx = rough.getContext('2d')!
  rctx.fillStyle = jacket ? '#858585' : marbled ? '#959595' : '#d6d6d6'
  rctx.fillRect(0, 0, w, h)
  if (!jacket && !marbled) {
    rctx.globalAlpha = 0.5
    rctx.globalCompositeOperation = 'overlay'
    rctx.fillStyle = rctx.createPattern(weaveTile(), 'repeat')!
    rctx.fillRect(0, 0, w, h)
    rctx.globalAlpha = 1
    rctx.globalCompositeOperation = 'source-over'
  }
  grain(rctx, w, h, seed + 3, jacket ? 10 : 20)
  // foil mask inverted → dark where foil is
  const inv = makeCanvas(w, h)
  const ictx = inv.getContext('2d')!
  ictx.fillStyle = '#fff'
  ictx.fillRect(0, 0, w, h)
  ictx.globalCompositeOperation = 'difference'
  ictx.drawImage(foil, 0, 0)
  ictx.globalCompositeOperation = 'source-over'
  ictx.fillStyle = 'rgba(255,255,255,0.42)'
  ictx.fillRect(0, 0, w, h)
  rctx.globalCompositeOperation = 'multiply'
  rctx.drawImage(inv, 0, 0)
  rctx.globalCompositeOperation = 'source-over'
  return rough
}

function cloneArt(src: CoverArt): CoverArt {
  const copy = (c: HTMLCanvasElement) => {
    const n = makeCanvas(c.width, c.height)
    n.getContext('2d')!.drawImage(c, 0, 0)
    return n
  }
  const plain: CoverArt = { color: copy(src.color), foil: copy(src.foil), rough: copy(src.rough), plain: null as unknown as CoverArt }
  plain.plain = plain
  return plain
}

let weave: HTMLCanvasElement | null = null
/** One repeat of a plain weave as a height map: light is the crown of a thread, dark the gap between two. */
function weaveTile(): HTMLCanvasElement {
  if (weave) return weave
  const cell = 5
  weave = makeCanvas(cell * 2, cell * 2)
  const ctx = weave.getContext('2d')!
  for (let cy = 0; cy < 2; cy++) {
    for (let cx = 0; cx < 2; cx++) {
      const x = cx * cell
      const y = cy * cell
      // Alternate threads run across and down, as warp passes over weft.
      const g = (cx + cy) % 2 === 0 ? ctx.createLinearGradient(0, y, 0, y + cell) : ctx.createLinearGradient(x, 0, x + cell, 0)
      g.addColorStop(0, '#3e3e3e')
      g.addColorStop(0.5, '#c2c2c2')
      g.addColorStop(1, '#3e3e3e')
      ctx.fillStyle = g
      ctx.fillRect(x, y, cell, cell)
    }
  }
  return weave
}

/** Set by drawArt: the small shelf art skips the weave, which would only shimmer at that size. */
let weaveOn = true

/** Woven book cloth in one colour. */
function cloth(ctx: Ctx, w: number, h: number, color: string, x0 = 0, x1 = w) {
  ctx.fillStyle = color
  ctx.fillRect(x0, 0, x1 - x0, h)
  if (!weaveOn) return
  ctx.save()
  ctx.globalAlpha = 0.42
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = ctx.createPattern(weaveTile(), 'repeat')!
  ctx.fillRect(x0, 0, x1 - x0, h)
  ctx.restore()
}

/** Smooth printed paper (dust jackets). */
function paper(ctx: Ctx, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
}

// ---------------------------------------------------------------------------
// Dust-jacket designs: flat printed colour, no foil
// ---------------------------------------------------------------------------

/** Light shapes on a dark jacket, dark shapes on a pale one. */
function jacketTones(t: BookTheme): string[] {
  const p = t.palette
  return [t.light ? p[5] : PAPER, p[2], t.second, p[3]]
}

/** A big emblem over a darker foot band where the title goes. */
function drawBlock(ctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  const [pale, accent, second] = jacketTones(t)
  paper(ctx, w, h, p[0])
  ctx.fillStyle = p[1]
  ctx.fillRect(0, h * 0.63, w, h * 0.37)
  const cx = w / 2
  const cy = h * 0.325
  const R = w * 0.3
  const kind = Math.floor(r() * 4)
  ctx.save()
  ctx.lineCap = 'round'
  if (kind === 0) {
    // observation wheel
    const n = 12
    ctx.strokeStyle = pale
    ctx.lineWidth = w * 0.006
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
      ctx.stroke()
    }
    ctx.lineWidth = w * 0.02
    ctx.beginPath()
    ctx.arc(cx, cy, R, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = accent
    ctx.lineWidth = w * 0.012
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.62, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      ctx.fillStyle = i % 2 ? accent : second
      ctx.beginPath()
      ctx.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, w * 0.032, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = pale
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.14, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 1) {
    // sunburst
    const n = 16 + Math.floor(r() * 3) * 4
    ctx.fillStyle = pale
    for (let i = 0; i < n; i += 2) {
      const a0 = (i / n) * Math.PI * 2
      const a1 = ((i + 1) / n) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(cx, cy, R * 1.08, a0, a1)
      ctx.arc(cx, cy, R * 0.3, a1, a0, true)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(cx, cy, R * 0.2, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 2) {
    // nested arches
    const by = h * 0.63
    const tones = [pale, accent, second, pale]
    ctx.lineCap = 'butt'
    ctx.lineWidth = R * 0.2
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = tones[i]
      ctx.beginPath()
      ctx.arc(cx, by, R * (1.36 - i * 0.32), Math.PI, 0)
      ctx.stroke()
    }
  } else {
    // a loop on its track
    const base = cy + R
    ctx.strokeStyle = pale
    ctx.lineWidth = w * 0.026
    ctx.beginPath()
    ctx.moveTo(-w * 0.05, base)
    ctx.lineTo(cx - R * 0.5, base)
    ctx.bezierCurveTo(cx + R * 1.5, base, cx + R * 1.2, cy - R, cx, cy - R)
    ctx.bezierCurveTo(cx - R * 1.2, cy - R, cx - R * 1.5, base, cx + R * 0.5, base)
    ctx.lineTo(w * 1.05, base)
    ctx.stroke()
    ctx.fillStyle = accent
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.arc(w * 0.14 + i * w * 0.062, base - w * 0.038, w * 0.022, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

/** Almost nothing: flat colour, the title set very large, one quiet shape rising from a corner. */
function drawBigType(ctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  paper(ctx, w, h, p[0])
  ctx.fillStyle = p[1]
  ctx.beginPath()
  if (r() > 0.5) ctx.arc(w, h, w * (0.5 + r() * 0.14), 0, Math.PI * 2)
  else ctx.rect(0, h * (0.8 + r() * 0.04), w, h)
  ctx.fill()
}

/** A grid of quarter-rounds, discs and squares above the title. */
function drawGrid(ctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const tones = [...jacketTones(t), t.palette[1]]
  paper(ctx, w, h, t.palette[0])
  const m = 84
  const cols = 5
  const s = (w - m * 2) / cols
  const rows = 4
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = m + col * s
      const y = m + row * s
      const k = r()
      ctx.fillStyle = tones[Math.floor(r() * tones.length)]
      ctx.beginPath()
      if (k < 0.12) continue
      if (k < 0.58) {
        const o = Math.floor(r() * 4)
        const px = x + (o % 2 ? s : 0)
        const py = y + (o > 1 ? s : 0)
        const a0 = [0, Math.PI / 2, -Math.PI / 2, Math.PI][o]
        ctx.moveTo(px, py)
        ctx.arc(px, py, s, a0, a0 + Math.PI / 2)
        ctx.closePath()
      } else if (k < 0.74) ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2)
      else if (k < 0.9) {
        const up = r() > 0.5
        ctx.arc(x + s / 2, up ? y + s : y, s / 2, up ? Math.PI : 0, up ? 0 : Math.PI)
        ctx.closePath()
      } else ctx.rect(x, y, s, s)
      ctx.fill()
    }
  }
}

/** Layered hills, like a coaster profile, under the title. */
function drawWaves(ctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  const [pale, accent, second, cool] = jacketTones(t)
  const tones = [second, accent, pale, cool, p[1]]
  paper(ctx, w, h, p[0])
  const top = h * 0.5
  const step = (h * 0.36) / tones.length
  tones.forEach((tone, i) => {
    const y0 = top + i * step
    const amp = h * (0.035 + r() * 0.03) * (i === tones.length - 1 ? 0.5 : 1)
    const f = 0.8 + r() * 1.3
    const ph = r() * Math.PI * 2
    ctx.fillStyle = tone
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let sIdx = 0; sIdx <= 60; sIdx++) {
      const u = sIdx / 60
      ctx.lineTo(u * w, y0 + amp * Math.sin(u * f * Math.PI * 2 + ph) + amp * 0.35 * Math.sin(u * f * 4.6 * Math.PI + ph * 2))
    }
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
  })
}

function drawCombed(ctx: Ctx, fctx: Ctx, w: number, h: number, palette: string[], r: () => number) {
  const tones = [palette[1], palette[0], palette[2], palette[1], palette[0], palette[5], palette[1], palette[4]]
  ctx.fillStyle = palette[1]
  ctx.fillRect(0, 0, w, h)
  const bands = 34 + Math.floor(r() * 14)
  const bandH = (h * 1.3) / bands
  const phases = Array.from({ length: 4 }, () => r() * Math.PI * 2)
  const freqs = [1.5 + r() * 1.5, 3 + r() * 3, 6 + r() * 5, 11 + r() * 7]
  const amps = [h * 0.09, h * 0.04, h * 0.018, h * 0.008]
  const skew = (r() - 0.5) * 0.6
  const band = (c: Ctx, b: number) => {
    const y0 = -h * 0.15 + b * bandH
    c.beginPath()
    c.moveTo(-w * 0.1, y0)
    const steps = 80
    for (let s = 0; s <= steps; s++) {
      const x = -w * 0.1 + (s / steps) * w * 1.2
      const u = x / w
      let y = y0 + u * skew * h * 0.3
      for (let k = 0; k < 4; k++) y += amps[k] * Math.sin(freqs[k] * u * Math.PI * 2 + phases[k] + b * 0.17)
      c.lineTo(x, y)
    }
    for (let s = steps; s >= 0; s--) {
      const x = -w * 0.1 + (s / steps) * w * 1.2
      const u = x / w
      let y = y0 + bandH * 1.15 + u * skew * h * 0.3
      for (let k = 0; k < 4; k++) y += amps[k] * Math.sin(freqs[k] * u * Math.PI * 2 + phases[k] + (b + 1) * 0.17)
      c.lineTo(x, y)
    }
    c.closePath()
  }
  for (let b = 0; b < bands; b++) {
    band(ctx, b)
    ctx.fillStyle = tones[b % tones.length]
    ctx.globalAlpha = 0.92
    ctx.fill()
    if (b % tones.length === 7) {
      // the foil thread
      band(fctx, b)
      fctx.fillStyle = '#fff'
      fctx.fill()
    }
  }
  ctx.globalAlpha = 1
}

/** A single stamped rosette. */
function drawRosette(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const centred = t.layout === LAYOUT.centred
  const rx = w * (0.3 + r() * 0.4)
  const ry = h * (0.3 + r() * 0.25)
  const rR = Math.min(w, h) * (0.22 + r() * 0.12)
  // Centred lettering takes a centred ornament, clear of the title beneath it.
  const cx = centred ? w / 2 : rx
  const cy = centred ? h * 0.3 : Math.min(ry, h * 0.46)
  const R = centred ? Math.min(rR, w * 0.25) : rR
  const petals = 7 + Math.floor(r() * 6)
  foiled(ctx, fctx, t.foil, (c) => {
    c.lineWidth = Math.max(2, w * 0.004)
    for (let i = 0; i < 3; i++) {
      c.beginPath()
      const steps = 240
      for (let s = 0; s <= steps; s++) {
        const a = (s / steps) * Math.PI * 2
        const rr = R * (0.55 + 0.45 * Math.abs(Math.cos((petals * a) / 2))) * (1 - i * 0.22)
        const x = cx + Math.cos(a) * rr
        const y = cy + Math.sin(a) * rr
        if (s === 0) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      c.closePath()
      c.stroke()
    }
    c.beginPath()
    c.arc(cx, cy, R * 0.12, 0, Math.PI * 2)
    c.fill()
  })
}

/** Fine diagonal foil lines. */
function drawDiagonals(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const n = 5 + Math.floor(r() * 5)
  const gap = w / (n + 1)
  const tilt = (0.3 + r() * 0.5) * (r() > 0.5 ? 1 : -1)
  const xs = Array.from({ length: n }, (_, i) => (i + 1) * gap + (r() - 0.5) * gap * 0.4)
  foiled(ctx, fctx, t.foil, (c) => {
    c.lineWidth = Math.max(2, w * 0.003)
    for (const x of xs) {
      c.beginPath()
      c.moveTo(x - tilt * h * 0.5, -h * 0.05)
      c.lineTo(x + tilt * h * 0.5, h * 1.05)
      c.stroke()
    }
  })
}

/** A gilt border: a heavy rule, a fine rule inside it, and corner ornaments. */
function drawFrame(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const m = w * 0.05
  const m2 = m + w * 0.02
  const corner = Math.floor(r() * 3)
  foiled(ctx, fctx, t.foil, (c) => {
    c.lineJoin = 'miter'
    c.lineWidth = w * 0.007
    c.strokeRect(m, m, w - m * 2, h - m * 2)
    c.lineWidth = w * 0.0025
    c.strokeRect(m2, m2, w - m2 * 2, h - m2 * 2)
    const q = w * 0.055
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const x = sx > 0 ? m2 : w - m2
      const y = sy > 0 ? m2 : h - m2
      c.beginPath()
      if (corner === 0) {
        // quarter-round
        c.arc(x, y, q, sy > 0 ? (sx > 0 ? 0 : Math.PI / 2) : sx > 0 ? -Math.PI / 2 : Math.PI, sy > 0 ? (sx > 0 ? Math.PI / 2 : Math.PI) : sx > 0 ? 0 : -Math.PI / 2)
        c.stroke()
      } else if (corner === 1) {
        // small square knot
        c.strokeRect(Math.min(x, x + sx * q * 0.8), Math.min(y, y + sy * q * 0.8), q * 0.8, q * 0.8)
      } else {
        // diamond
        const cx = x + sx * q * 0.55
        const cy = y + sy * q * 0.55
        c.moveTo(cx, cy - q * 0.3)
        c.lineTo(cx + q * 0.3, cy)
        c.lineTo(cx, cy + q * 0.3)
        c.lineTo(cx - q * 0.3, cy)
        c.closePath()
        c.fill()
      }
    }
  })
}

/** Vertical ticking: tone-on-tone stripes with the odd foil one. */
function drawPinstripes(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const n = 9 + Math.floor(r() * 12)
  const gap = w / n
  const triple = r() > 0.5
  const every = 3 + Math.floor(r() * 3)
  ctx.fillStyle = t.palette[1]
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * gap
    if (i % every === every - 1) continue
    ctx.globalAlpha = 0.55
    ctx.fillRect(x - gap * 0.06, 0, gap * 0.12, h)
    if (triple) {
      ctx.globalAlpha = 0.35
      ctx.fillRect(x - gap * 0.2, 0, gap * 0.03, h)
      ctx.fillRect(x + gap * 0.17, 0, gap * 0.03, h)
    }
  }
  ctx.globalAlpha = 1
  foiled(ctx, fctx, t.foil, (c) => {
    for (let i = every - 1; i < n; i += every) c.fillRect((i + 0.5) * gap - w * 0.002, 0, w * 0.004, h)
  })
}

/** Quarter binding: a strip of second cloth at the spine, a foil rule, and a small repeat on the board. */
function drawQuarter(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const sw = quarterWidth(w, t)
  cloth(ctx, w, h, t.palette[0])
  // small repeat on the paper side
  const kind = Math.floor(r() * 4)
  const step = w * (0.05 + r() * 0.03)
  ctx.fillStyle = ctx.strokeStyle = t.palette[1]
  ctx.globalAlpha = 0.5
  ctx.lineWidth = w * 0.003
  if (kind < 3) {
    let row = 0
    for (let y = step / 2; y < h; y += step * 0.86, row++) {
      for (let x = sw + step / 2 + (row % 2 ? step / 2 : 0); x < w; x += step) {
        ctx.beginPath()
        if (kind === 0) ctx.arc(x, y, step * 0.09, 0, Math.PI * 2)
        else if (kind === 1) {
          ctx.moveTo(x, y - step * 0.16)
          ctx.lineTo(x + step * 0.12, y)
          ctx.lineTo(x, y + step * 0.16)
          ctx.lineTo(x - step * 0.12, y)
          ctx.closePath()
        } else {
          ctx.rect(x - step * 0.14, y - step * 0.015, step * 0.28, step * 0.03)
          ctx.rect(x - step * 0.015, y - step * 0.14, step * 0.03, step * 0.28)
        }
        ctx.fill()
      }
    }
  }
  ctx.globalAlpha = 1
  cloth(ctx, w, h, t.second, 0, sw)
  foiled(ctx, fctx, t.foil, (c) => {
    c.fillRect(sw - w * 0.004, 0, w * 0.006, h)
    c.fillRect(sw + w * 0.012, 0, w * 0.002, h)
  })
}

function quarterWidth(w: number, t: BookTheme) {
  return w * (0.2 + ((t.bands + t.style) % 3) * 0.035)
}

/** Nested wobbly rings, like a contour map or the end of a log. */
function drawContours(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const cx = w * (0.15 + r() * 0.7)
  const cy = h * (0.1 + r() * 0.55)
  const gap = w * (0.028 + r() * 0.018)
  const ph = Array.from({ length: 4 }, () => r() * Math.PI * 2)
  const am = [0.16 + r() * 0.1, 0.09 + r() * 0.06, 0.05 + r() * 0.04, 0.03]
  const far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 1.25
  const rings = Math.ceil(far / gap)
  const foilEvery = 5 + Math.floor(r() * 3)
  const ring = (c: Ctx, i: number) => {
    const R = (i + 0.6) * gap
    c.beginPath()
    const steps = 96
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2
      let k = 1
      for (let j = 0; j < 4; j++) k += am[j] * Math.sin((j + 2) * a + ph[j] + i * 0.045 * (j + 1))
      const x = cx + Math.cos(a) * R * k
      const y = cy + Math.sin(a) * R * k * 1.12
      if (s === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.closePath()
  }
  ctx.strokeStyle = t.palette[1]
  ctx.lineWidth = w * 0.0035
  ctx.globalAlpha = 0.6
  for (let i = 0; i < rings; i++) {
    if (i % foilEvery === foilEvery - 1) continue
    ring(ctx, i)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  foiled(ctx, fctx, t.foil, (c) => {
    c.lineWidth = w * 0.003
    for (let i = foilEvery - 1; i < rings; i += foilEvery) {
      ring(c, i)
      c.stroke()
    }
  })
}

/** A scatter of leaves with foil berries. */
function drawLeaves(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  const tones = [p[1], p[1], p[2], p[3], p[5]]
  const step = w * (0.1 + r() * 0.035)
  const berries: [number, number, number][] = []
  let row = 0
  for (let y = -step * 0.2; y < h + step; y += step * 0.82, row++) {
    for (let x = (row % 2 ? step / 2 : 0) - step * 0.2; x < w + step; x += step) {
      const px = x + (r() - 0.5) * step * 0.45
      const py = y + (r() - 0.5) * step * 0.45
      const len = step * (0.34 + r() * 0.22)
      const wid = len * (0.32 + r() * 0.16)
      const rot = r() * Math.PI * 2
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(rot)
      ctx.fillStyle = tones[Math.floor(r() * tones.length)]
      ctx.globalAlpha = 0.82
      ctx.beginPath()
      ctx.moveTo(-len, 0)
      ctx.quadraticCurveTo(0, -wid * 1.5, len, 0)
      ctx.quadraticCurveTo(0, wid * 1.5, -len, 0)
      ctx.fill()
      // midrib
      ctx.globalAlpha = 0.35
      ctx.strokeStyle = p[0]
      ctx.lineWidth = w * 0.002
      ctx.beginPath()
      ctx.moveTo(-len * 0.8, 0)
      ctx.lineTo(len * 0.8, 0)
      ctx.stroke()
      ctx.restore()
      if (r() > 0.62) berries.push([px + Math.cos(rot + 1.6) * len * 0.9, py + Math.sin(rot + 1.6) * len * 0.9, step * (0.035 + r() * 0.03)])
    }
  }
  ctx.globalAlpha = 1
  foiled(ctx, fctx, t.foil, (c) => {
    for (const [x, y, rad] of berries) {
      c.beginPath()
      c.arc(x, y, rad, 0, Math.PI * 2)
      c.fill()
    }
  })
}

/** Overlapping fish-scale arcs. */
function drawScallops(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const n = 6 + Math.floor(r() * 5)
  const R = w / n / 2
  const rowH = R * (0.82 + r() * 0.2)
  const foilRow = 3 + Math.floor(r() * 3)
  const arcs = (c: Ctx, row: number, scale: number) => {
    const y = row * rowH
    for (let i = -1; i <= n; i++) {
      const x = (i + (row % 2 ? 1 : 0.5)) * R * 2
      c.beginPath()
      c.arc(x, y, R * scale, 0, Math.PI)
      c.stroke()
    }
  }
  const rows = Math.ceil(h / rowH) + 1
  ctx.strokeStyle = t.palette[1]
  ctx.lineWidth = w * 0.0045
  ctx.globalAlpha = 0.6
  for (let row = -1; row < rows; row++) {
    arcs(ctx, row, 1)
    if (row % foilRow) arcs(ctx, row, 0.62)
  }
  ctx.globalAlpha = 1
  foiled(ctx, fctx, t.foil, (c) => {
    c.lineWidth = w * 0.003
    for (let row = 0; row < rows; row += foilRow) arcs(c, row, 0.62)
  })
}

/** Terrazzo: irregular chips of colour, a few of them foil. */
function drawTerrazzo(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  const tones = [p[5], p[2], p[3], p[1], t.second, p[5]]
  const count = 90 + Math.floor(r() * 60)
  const chip = (c: Ctx, x: number, y: number, size: number, sides: number, rot: number, jit: number[]) => {
    c.beginPath()
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2
      const rr = size * jit[i]
      const px = x + Math.cos(a) * rr
      const py = y + Math.sin(a) * rr * 0.8
      if (i === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    c.fill()
  }
  const foilChips: Parameters<typeof chip>[] = []
  for (let i = 0; i < count; i++) {
    const x = r() * w
    const y = r() * h
    const size = w * (0.012 + r() * r() * 0.045)
    const sides = 4 + Math.floor(r() * 3)
    const rot = r() * Math.PI * 2
    const jit = Array.from({ length: sides }, () => 0.6 + r() * 0.6)
    if (r() > 0.9) foilChips.push([ctx, x, y, size * 0.8, sides, rot, jit])
    else {
      ctx.fillStyle = tones[Math.floor(r() * tones.length)]
      ctx.globalAlpha = 0.9
      chip(ctx, x, y, size, sides, rot, jit)
    }
  }
  ctx.globalAlpha = 1
  foiled(ctx, fctx, t.foil, (c) => {
    for (const [, x, y, size, sides, rot, jit] of foilChips) chip(c, x, y, size, sides, rot, jit)
  })
}

/** Broad vertical bands of cloth with foil rules between some of them. */
function drawBands(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const p = t.palette
  const tones = [p[0], t.second, p[1], p[2], p[0], p[3]]
  const n = 4 + Math.floor(r() * 4)
  const weights = Array.from({ length: n }, () => 0.4 + r())
  const total = weights.reduce((a, b) => a + b, 0)
  const start = Math.floor(r() * tones.length)
  const edges: number[] = []
  let x = 0
  weights.forEach((wt, i) => {
    const bw = (wt / total) * w
    cloth(ctx, w, h, tones[(start + i) % tones.length], x, x + bw + 1)
    x += bw
    if (i < n - 1 && r() > 0.35) edges.push(x)
  })
  foiled(ctx, fctx, t.foil, (c) => {
    for (const e of edges) c.fillRect(e - w * 0.0025, 0, w * 0.005, h)
  })
}

/** A night sky of foil dots and a few four-point stars. */
function drawStars(ctx: Ctx, fctx: Ctx, w: number, h: number, t: BookTheme, r: () => number) {
  const dots = Array.from({ length: 70 + Math.floor(r() * 50) }, () => [r() * w, r() * h * 0.78, w * (0.0015 + r() * r() * 0.006)])
  const stars = Array.from({ length: 5 + Math.floor(r() * 5) }, () => [w * (0.1 + r() * 0.8), h * (0.06 + r() * 0.6), w * (0.018 + r() * 0.03)])
  foiled(ctx, fctx, t.foil, (c) => {
    for (const [x, y, rad] of dots) {
      c.beginPath()
      c.arc(x, y, rad, 0, Math.PI * 2)
      c.fill()
    }
    for (const [x, y, s] of stars) {
      c.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2
        const rr = i % 2 ? s * 0.22 : s
        if (i === 0) c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
        else c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
      }
      c.closePath()
      c.fill()
    }
  })
}

// One shared noise tile, laid over the art as a pattern: far cheaper than touching every pixel per book.
let noise: HTMLCanvasElement | null = null
function noiseTile(): HTMLCanvasElement {
  if (noise) return noise
  const n = 256
  noise = makeCanvas(n, n)
  const ctx = noise.getContext('2d')!
  const img = ctx.createImageData(n, n)
  const g = rng(977)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = g()
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v > 0.5 ? 255 : 0
    img.data[i + 3] = Math.abs(v - 0.5) * 2 * 255
  }
  ctx.putImageData(img, 0, 0)
  return noise
}

function grain(ctx: Ctx, _w: number, _h: number, seed: number, strength: number) {
  pixels(ctx, () => {
    const c = ctx.canvas
    ctx.globalAlpha = Math.min(1, strength / 110)
    ctx.translate(-(seed % 256), -((seed >>> 8) % 256))
    ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat')!
    ctx.fillRect(0, 0, c.width + 256, c.height + 256)
  })
}

/** Pick the largest font size (≤ basePx, ≥ minPx) at which `text` fits in maxW; ellipsise if it still does not. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, basePx: number, minPx: number, font: (px: number) => string): { text: string; font: string; px: number } {
  let px = basePx
  ctx.font = font(px)
  while (ctx.measureText(text).width > maxW && px > minPx) {
    px -= 1
    ctx.font = font(px)
  }
  let t = text
  while (ctx.measureText(t).width > maxW && t.length > 4) t = t.replace(/[^…]{1}…?$/, '…')
  return { text: t, font: ctx.font, px }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur)
      cur = w
    } else cur = t
  }
  if (cur) lines.push(cur)
  return lines
}

// ---------------------------------------------------------------------------
// Press mark (the fal-generated emblem) — preloaded once, drawn tinted on canvases
// ---------------------------------------------------------------------------
let logoImg: HTMLImageElement | null = null
let logoPromise: Promise<void> | null = null

/** Resolve once the emblem is available (or failed); art generation waits for this. */
export function preloadLogo(url: string): Promise<void> {
  if (!logoPromise) {
    logoPromise = new Promise((res) => {
      const img = new Image()
      img.onload = () => {
        logoImg = img
        res()
      }
      img.onerror = () => res()
      img.src = url
    })
  }
  return logoPromise
}

let ready: Promise<void> | null = null
/** Resolves when the lettering face and the press mark are loaded, i.e. covers can be painted. */
export function artReady(): Promise<void> {
  if (!ready) {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    const logo = preloadLogo(LOGO_URL)
    const all = fonts
      ? Promise.all([fonts.load('700 76px Newsreader'), fonts.load('italic 500 42px Newsreader'), fonts.load('500 58px Newsreader'), logo]).then(() => fonts.ready)
      : logo
    ready = all.then(
      () => undefined,
      () => undefined,
    )
  }
  return ready
}

/** Draw the emblem centred at (x, y) with the given height, tinted to `color`. Falls back to a drawn mark. */
function pressMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  if (logoImg && logoImg.naturalWidth) {
    const h = size
    const w = (h * logoImg.naturalWidth) / logoImg.naturalHeight
    const tmp = makeCanvas(Math.ceil(w), Math.ceil(h))
    const t = tmp.getContext('2d')!
    t.drawImage(logoImg, 0, 0, w, h)
    t.globalCompositeOperation = 'source-in'
    t.fillStyle = color
    t.fillRect(0, 0, tmp.width, tmp.height)
    ctx.drawImage(tmp, x - w / 2, y - h / 2)
    return
  }
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = size * 0.07
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.arc(x, y, size * 0.45, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x - size * 0.2, y + size * 0.18)
  ctx.lineTo(x, y - size * 0.22)
  ctx.lineTo(x + size * 0.2, y + size * 0.18)
  ctx.stroke()
  ctx.restore()
}

/** Letter-spaced text (small capitals for the imprint), drawn glyph by glyph so it works in every browser. */
function spaced(c: Ctx, text: string, x: number, y: number, track: number, align: 'left' | 'center' | 'right'): number {
  const chars = [...text]
  const widths = chars.map((ch) => c.measureText(ch).width)
  const total = widths.reduce((sum, v) => sum + v, 0) + track * (chars.length - 1)
  let px = align === 'left' ? x : align === 'center' ? x - total / 2 : x - total
  const prev = c.textAlign
  c.textAlign = 'left'
  chars.forEach((ch, i) => {
    c.fillText(ch, px, y)
    px += widths[i] + track
  })
  c.textAlign = prev
  return total
}

/** Break the title into lines at the largest size (≤ base, ≥ min) where no word overflows and it takes at most `maxLines`. */
function setTitle(ctx: Ctx, title: string, maxW: number, base: number, min: number, maxLines: number, weight = 700): { lines: string[]; px: number } {
  let px = base
  for (;;) {
    ctx.font = `${weight} ${px}px ${FONT}`
    const lines = wrap(ctx, title, maxW)
    if (px <= min || (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW))) return { lines, px }
    px -= 2
  }
}

/** A small binder's ornament: a diamond on a fine rule. */
function ornament(c: Ctx, cx: number, y: number, half: number) {
  c.fillRect(cx - half, y - 1.25, half - 12, 2.5)
  c.fillRect(cx + 12, y - 1.25, half - 12, 2.5)
  c.beginPath()
  c.moveTo(cx, y - 6)
  c.lineTo(cx + 6, y)
  c.lineTo(cx, y + 6)
  c.lineTo(cx - 6, y)
  c.closePath()
  c.fill()
}

/**
 * Front cover at the true W:L aspect. On dark cloth the lettering is stamped in
 * foil; on pale cloth and on dust jackets it is printed in ink. Four layouts
 * (see LAYOUT); on a patterned board the lettering gets a panel of plain cloth,
 * as a binder would leave one.
 */
export function drawCover(title: string, author: string, theme: BookTheme, seed: number, aspect: number, opts: ArtOptions = {}): CoverArt {
  const w = COVER_W
  const h = Math.round(COVER_W / aspect)
  const art = drawArt(w, h, theme, seed, 'cover', opts)
  if (!opts.lite) art.plain = cloneArt(art)
  const ctx = art.color.getContext('2d')!
  const fctx = art.foil.getContext('2d')!
  ctx.setTransform(art.color.width / w, 0, 0, art.color.height / h, 0, 0)
  fctx.setTransform(art.foil.width / w, 0, 0, art.foil.height / h, 0, 0)

  const jacket = theme.binding === 'jacket'
  const stamped = !jacket && !theme.light
  const style = theme.style
  const layout = theme.layout
  const p = theme.palette
  const M = 84
  const left = style === STYLE.quarter ? quarterWidth(w, theme) + 48 : M
  const right = w - M
  const imprint = author.toUpperCase()
  const IMP = 25
  const impFont = `600 ${IMP}px ${FONT}`
  const track = IMP * 0.17
  const darkPanel = PANEL_DARK.has(style)
  const anyPanel = darkPanel || PANEL_CLOTH.has(style)
  const panels: [number, number, number, number][] = []
  weaveOn = !opts.lite

  /** Draw on the board and, where the lettering is stamped, on the foil mask. */
  const ink = (fn: (c: Ctx) => void) => {
    ctx.fillStyle = ctx.strokeStyle = theme.ink
    fn(ctx)
    if (stamped) {
      fctx.fillStyle = fctx.strokeStyle = '#fff'
      fn(fctx)
    }
  }
  /** A reserved panel: plain cloth (or paper), nothing of the pattern or its foil left under the lettering. */
  const reserve = (x0: number, y0: number, x1: number, y1: number, fill: string, rules: 1 | 2) => {
    panels.push([x0, y0, x1, y1])
    ctx.save()
    ctx.beginPath()
    ctx.rect(x0, y0, x1 - x0, y1 - y0)
    ctx.clip()
    if (fill === '#efe6d2' || jacket) paper(ctx, w, h, fill)
    else cloth(ctx, w, h, fill)
    ctx.restore()
    fctx.fillStyle = '#000'
    fctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    foiled(ctx, fctx, theme.foil, (c) => {
      c.lineJoin = 'miter'
      c.lineWidth = 3
      c.strokeRect(x0 + 9, y0 + 9, x1 - x0 - 18, y1 - y0 - 18)
      if (rules === 2) {
        c.lineWidth = 1.3
        c.strokeRect(x0 + 17, y0 + 17, x1 - x0 - 34, y1 - y0 - 34)
      }
    })
  }
  const mark = (x: number, y: number, size: number) => {
    pressMark(ctx, x, y, size, theme.ink)
    if (stamped) pressMark(fctx, x, y, size, '#fff')
  }

  if (layout === LAYOUT.centred) {
    const rosette = style === STYLE.rosette
    ctx.font = `700 68px ${FONT}`
    const { lines, px } = setTitle(ctx, title, w * 0.66, 68, 46, 4)
    const lh = px * 1.1
    const yc = h * (rosette ? 0.67 : 0.52)
    const top = yc - (lines.length * lh) / 2
    if (!rosette) mark(w / 2, h * 0.21, 124)
    ink((c) => {
      c.textAlign = 'center'
      c.textBaseline = 'alphabetic'
      ornament(c, w / 2, top - 34, w * 0.13)
      c.font = `700 ${px}px ${FONT}`
      lines.forEach((line, i) => c.fillText(line, w / 2, top + i * lh + px * 0.8))
      ornament(c, w / 2, top + lines.length * lh + 30, w * 0.13)
      c.font = impFont
      spaced(c, imprint, w / 2, h - M - 26, track, 'center')
    })
  } else if (layout === LAYOUT.label) {
    const x0 = w * 0.13
    const x1 = w * 0.87
    const { lines, px } = setTitle(ctx, title, x1 - x0 - 96, 60, 42, 4)
    const lh = px * 1.1
    const y0 = h * 0.125
    const yTitle = y0 + 58
    const yRule = yTitle + lines.length * lh + 22
    const yImp = yRule + 46
    const y1 = yImp + 46
    // A pasted label: dark leather-like cloth under foil, or cream paper under ink.
    reserve(x0, y0, x1, y1, theme.light ? '#efe6d2' : darkPanel ? p[1] : shade(theme.second, 0.72), 2)
    ink((c) => {
      c.textAlign = 'center'
      c.textBaseline = 'alphabetic'
      c.font = `700 ${px}px ${FONT}`
      lines.forEach((line, i) => c.fillText(line, w / 2, yTitle + i * lh + px * 0.8))
      ornament(c, w / 2, yRule, w * 0.09)
      c.font = impFont
      spaced(c, imprint, w / 2, yImp, track, 'center')
    })
    // On a patterned board the mark gets its own small plaque.
    if (anyPanel) reserve(w / 2 - 82, h - M - 56 - 82, w / 2 + 82, h - M - 56 + 82, theme.light ? '#efe6d2' : darkPanel ? p[1] : shade(theme.second, 0.72), 1)
    mark(w / 2, h - M - 56, anyPanel ? 92 : 104)
  } else if (layout === LAYOUT.head) {
    const big = style === STYLE.bigtype
    const { lines, px } = setTitle(ctx, title, right - left, big ? 128 : 76, big ? 64 : 50, big ? 5 : 4)
    const lh = px * (big ? 0.98 : 1.08)
    const top = M + (anyPanel ? 14 : 0)
    const yRule = top + lines.length * lh + (big ? 34 : 26)
    const yImp = yRule + (big ? 62 : 48)
    if (anyPanel) reserve(44, 44, w - 44, yImp + 44, darkPanel ? p[1] : p[0], 1)
    ink((c) => {
      c.textAlign = 'left'
      c.textBaseline = 'alphabetic'
      c.font = `700 ${px}px ${FONT}`
      lines.forEach((line, i) => c.fillText(line, left, top + i * lh + px * 0.8))
      if (!big) c.fillRect(left, yRule, 96, 3)
      c.font = impFont
      spaced(c, imprint, left, yImp, track, 'left')
    })
    if (big) {
      // A printed bar in the jacket's accent colour, not the ink.
      ctx.fillStyle = p[2]
      ctx.fillRect(left, yRule - 6, 132, 12)
    }
    mark(right - 46, h - M - 46, 92)
  } else {
    // foot
    const { lines, px } = setTitle(ctx, title, Math.min(w * 0.68, right - left - 20), 76, 50, 4)
    const lh = px * 1.08
    const yImp = h - M - (anyPanel ? 16 : 4)
    const yRule = yImp - 50
    const yLast = yRule - 30
    const top = yLast - (lines.length - 1) * lh - px * 0.8
    if (anyPanel) reserve(44, top - 50, w - 44, h - 44, darkPanel ? p[1] : p[0], 1)
    ink((c) => {
      c.textAlign = 'left'
      c.textBaseline = 'alphabetic'
      c.font = `700 ${px}px ${FONT}`
      lines.forEach((line, i) => c.fillText(line, left, yLast - (lines.length - 1 - i) * lh))
      c.fillRect(left, yRule, 96, 3)
      c.font = impFont
      spaced(c, imprint, left, yImp, track, 'left')
    })
    mark(right - 46 - (anyPanel ? 10 : 0), yImp - 38, 92)
  }

  if (!jacket) {
    // The cloth darkens a little where it turns into the joint.
    const g = ctx.createLinearGradient(0, 0, w * 0.045, 0)
    g.addColorStop(0, 'rgba(0,0,0,0.26)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w * 0.045, h)
  }
  if (!opts.lite) {
    art.rough = roughness(art.foil, theme, seed)
    // Panels are pressed slightly into the board.
    const rctx = art.rough.getContext('2d')!
    rctx.setTransform(art.rough.width / w, 0, 0, art.rough.height / h, 0, 0)
    rctx.fillStyle = 'rgba(0,0,0,0.1)'
    for (const [x0, y0, x1, y1] of panels) rctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  }
  return art
}

/** Spine at the true T:L aspect, drawn horizontally (reads top→bottom when standing). */
export function drawSpine(title: string, author: string, theme: BookTheme, seed: number, lengthOverThickness: number, opts: ArtOptions = {}): CoverArt {
  const w = SPINE_W
  const h = Math.round(SPINE_W / lengthOverThickness)
  const art = drawArt(w, h, theme, seed, 'spine', { ...opts, noRough: true })
  const ctx = art.color.getContext('2d')!
  const fctx = art.foil.getContext('2d')!
  ctx.setTransform(art.color.width / w, 0, 0, art.color.height / h, 0, 0)
  fctx.setTransform(art.foil.width / w, 0, 0, art.foil.height / h, 0, 0)
  const jacket = theme.binding === 'jacket'
  const stamped = !jacket && !theme.light
  weaveOn = !opts.lite
  if (jacket) {
    // The publisher's block at the tail of a jacket spine.
    ctx.fillStyle = theme.palette[1]
    ctx.fillRect(w - h * 1.05, 0, h * 1.05, h)
  } else {
    ctx.fillStyle = theme.light ? 'rgba(0,0,0,0.05)' : 'rgba(0,0,0,0.14)'
    ctx.fillRect(0, 0, w, h)
  }

  // Binder's decoration, kept clear of the lettering.
  const rule = Math.max(3, h * 0.014)
  const bands = theme.bands
  const lx0 = w * 0.335
  const lx1 = w * 0.785
  if (bands === 2) {
    // A title label in a second, darker cloth (or cream paper on a pale book).
    ctx.save()
    ctx.beginPath()
    ctx.rect(lx0, h * 0.09, lx1 - lx0, h * 0.82)
    ctx.clip()
    if (theme.light) paper(ctx, w, h, '#efe6d2')
    else cloth(ctx, w, h, theme.style === STYLE.quarter ? shade(theme.palette[0], 0.6) : shade(theme.second, 0.7))
    ctx.restore()
    fctx.fillStyle = '#000'
    fctx.fillRect(lx0, h * 0.09, lx1 - lx0, h * 0.82)
  }
  if (bands === 3) {
    // Raised cords under the cloth: a light crown with a shadow either side.
    for (const x of [w * 0.315, w * 0.805]) {
      const bw = h * 0.07
      const g = ctx.createLinearGradient(x, 0, x + bw, 0)
      g.addColorStop(0, 'rgba(0,0,0,0.34)')
      g.addColorStop(0.35, 'rgba(255,255,255,0.2)')
      g.addColorStop(0.65, 'rgba(255,255,255,0.08)')
      g.addColorStop(1, 'rgba(0,0,0,0.38)')
      ctx.fillStyle = g
      ctx.fillRect(x, 0, bw, h)
    }
  }
  foiled(ctx, fctx, theme.foil, (c) => {
    if (bands === 1 || bands === 3) {
      for (const x of [h * 0.12, h * 0.19, w - h * 0.12, w - h * 0.19]) c.fillRect(x - rule / 2, 0, rule, h)
    }
    if (bands === 3) {
      for (const x of [w * 0.315, w * 0.315 + h * 0.07, w * 0.805, w * 0.805 + h * 0.07]) c.fillRect(x - rule / 2, 0, rule, h)
    }
    if (bands === 2) {
      c.lineJoin = 'miter'
      c.lineWidth = rule * 0.8
      c.strokeRect(lx0 + rule, h * 0.09 + rule, lx1 - lx0 - rule * 2, h * 0.82 - rule * 2)
    }
  })

  // Imprint in small spaced capitals at the head; the title in the middle; the mark at the tail.
  const imprint = author.toUpperCase()
  let ipx = Math.round(h * 0.125)
  const iFont = (px: number) => `600 ${px}px ${FONT}`
  const iWidth = (px: number) => {
    ctx.font = iFont(px)
    return ctx.measureText(imprint).width + px * 0.16 * (imprint.length - 1)
  }
  while (ipx > h * 0.085 && iWidth(ipx) > w * 0.215) ipx -= 1
  // Title: one line at full size if it fits; otherwise two stacked lines; only then shrink.
  const titleMax = w * 0.4
  const base = Math.round(h * 0.23)
  const weight = jacket ? 700 : 600
  ctx.font = `${weight} ${base}px ${FONT}`
  let lines: string[]
  let tpx = base
  if (ctx.measureText(title).width <= titleMax) lines = [title]
  else {
    const two = Math.round(h * 0.17)
    ctx.font = `${weight} ${two}px ${FONT}`
    const wrapped = wrap(ctx, title, titleMax)
    if (wrapped.length <= 2) {
      lines = wrapped
      tpx = two
    } else {
      const t = fitText(ctx, title, titleMax, base, Math.round(h * 0.13), (px) => `${weight} ${px}px ${FONT}`)
      lines = [t.text]
      tpx = t.px
    }
  }
  const text = (c: Ctx, color: string) => {
    c.fillStyle = color
    c.textBaseline = 'middle'
    c.font = iFont(ipx)
    spaced(c, imprint, h * 0.34, h / 2 + 2, ipx * 0.16, 'left')
    c.textAlign = 'center'
    c.font = `${weight} ${tpx}px ${FONT}`
    const lh = tpx * 1.02
    const y0 = h / 2 + 2 - ((lines.length - 1) * lh) / 2
    lines.forEach((line, i) => c.fillText(line, w * 0.56, y0 + i * lh))
    c.textAlign = 'left'
  }
  text(ctx, theme.ink)
  if (stamped) text(fctx, '#fff')
  pressMark(ctx, w - h * 0.52, h / 2, h * 0.34, theme.ink)
  if (stamped) pressMark(fctx, w - h * 0.52, h / 2, h * 0.34, '#fff')
  if (!opts.lite) art.rough = roughness(art.foil, theme, seed)
  return art
}

function lighten(hex: string): string {
  const { h, s, l } = hexToHsl(hex)
  return hslToHex(h, s, Math.min(0.82, l + 0.08))
}

/** The same hue, darker (k < 1). */
function shade(hex: string, k: number): string {
  const { h, s, l } = hexToHsl(hex)
  return hslToHex(h, s, Math.max(0.06, l * k))
}

/**
 * Page edges: a tall strip of fine lines, one per leaf, with a slightly darker
 * line where one gathering of pages meets the next. v runs across the thickness.
 */
export function drawPages(): HTMLCanvasElement {
  const n = 224
  const c = makeCanvas(8, n)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#f2ecdd'
  ctx.fillRect(0, 0, 8, n)
  const g = rng(5)
  for (let i = 0; i < n; i++) {
    const v = g()
    ctx.fillStyle = i % 28 === 27 ? 'rgba(60,45,30,0.3)' : v > 0.55 ? `rgba(70,55,35,${0.06 + v * 0.1})` : `rgba(255,255,255,${0.1 + v * 0.3})`
    ctx.fillRect(0, i, 8, 1)
  }
  return c
}

/** Rotate horizontal spine art into the tall canvas the −x face / spine cylinder expects. */
export function tallCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const tall = makeCanvas(src.height, src.width)
  const ctx = tall.getContext('2d')!
  ctx.translate(tall.width, 0)
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(src, 0, 0)
  return tall
}

// ---------------------------------------------------------------------------
// colour utils
// ---------------------------------------------------------------------------

export function hexToHsl(hex: string) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const r = parseInt(h.slice(0, 2), 16) / 255
  const g = parseInt(h.slice(2, 4), 16) / 255
  const b = parseInt(h.slice(4, 6), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let hue = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60
    else if (max === g) hue = ((b - r) / d + 2) * 60
    else hue = ((r - g) / d + 4) * 60
  }
  return { h: hue, s, l }
}

export function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let [r, g, b] = [0, 0, 0]
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const to = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

export { PRESS_BG }
