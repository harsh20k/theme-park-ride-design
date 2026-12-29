import { forwardRef, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Book } from './books'
import { COVER_IMAGES } from './covers'
import { STYLE, drawCover, drawPages, drawSpine, tallCanvas, type CoverArt } from './theme'

/**
 * A built hardcover, standing frame: x = width (spine at −x), y = height,
 * z = thickness (front cover at +z).
 *
 *  - two cover boards with a small overhang past the page block, every edge
 *    and corner softly rounded
 *  - a recessed hinge strip (the "joint" / crimp) where each board meets the spine
 *  - an inset page block with a hollowed fore-edge and fine page lines on head,
 *    tail and fore-edge; plain, gilt or sprayed
 *  - a shallow rounded spine joining the boards, closed at head and tail
 *  - striped headbands at the head and tail of the page block; a ribbon marker on some
 *  - two bindings: stamped cloth (woven and matte with a soft sheen, foil pressed
 *    into it) and a printed dust jacket (smooth paper under a light varnish)
 *
 * Art is generated lazily (one book per frame) so the page never stalls; until
 * then a plain cloth material in the book's colour stands in. A few books have a
 * photographed cover (see covers.ts): the procedural art shows until the photo loads.
 */
export interface BookDims {
  W: number
  L: number
  T: number
}

interface Props {
  book: Book
  dims: BookDims
  /** Generate the real cover art (when the book is near the viewport). */
  wanted: boolean
}

/** Unrolled width of the squashed spine as a multiple of the thickness T. */
export const SPINE_ARC = 1.14

/** Width of the hinge strip as a fraction of the board width. */
export const HINGE_FRAC = 0.045

const pagesTexture = (() => {
  let t: THREE.CanvasTexture | null = null
  return () => {
    if (!t) {
      t = new THREE.CanvasTexture(drawPages())
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
    }
    return t
  }
})()

function tex(canvas: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(canvas)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * Surface finishes. The art's grey map is both roughness and height, so the
 * material's own roughness stays at 1 and the map decides.
 *  - cloth: no varnish, a soft fabric sheen at grazing angles, foil where the mask says
 *  - marbled paper over boards: smoother, a faint glaze
 *  - dust jacket: printed paper under a light varnish, no foil
 */
const CLOTH = { roughness: 1, clearcoat: 0, sheen: 0.5, sheenRoughness: 0.5, envMapIntensity: 0.85, bumpScale: 1.1, transparent: true }
const MARBLED = { roughness: 1, clearcoat: 0.25, clearcoatRoughness: 0.45, sheen: 0, envMapIntensity: 0.7, bumpScale: 0.6, transparent: true }
const JACKET = { roughness: 1, clearcoat: 0.55, clearcoatRoughness: 0.24, sheen: 0, envMapIntensity: 0.6, bumpScale: 0.3, transparent: true }

function finishFor(book: Book) {
  return book.theme.binding === 'jacket' ? JACKET : book.theme.style === STYLE.marble ? MARBLED : CLOTH
}

function coverMaterial(art: CoverArt, rotate: boolean, book: Book): THREE.MeshPhysicalMaterial {
  const jacket = book.theme.binding === 'jacket'
  const c = rotate ? tallCanvas(art.color) : art.color
  const r = tex(rotate ? tallCanvas(art.rough) : art.rough, false)
  const mat = new THREE.MeshPhysicalMaterial({ map: tex(c), roughnessMap: r, bumpMap: r, ...finishFor(book) })
  if (!jacket) {
    // Jackets are printed, not stamped: no foil mask to keep.
    mat.metalnessMap = tex(rotate ? tallCanvas(art.foil) : art.foil, false)
    mat.metalness = 1
    mat.sheenColor = new THREE.Color(book.theme.palette[0]).lerp(WHITE, 0.45)
  }
  return mat
}

const WHITE = new THREE.Color('#ffffff')

/**
 * A photographed cover (3:4 studio shot of the whole book) cropped to the board's
 * W:L face. Starts as the procedural cover so the board is never blank; the photo
 * replaces it when it has loaded, and a failed load keeps the procedural art.
 */
function imageCoverMaterial(url: string, aspect: number, fallback: CoverArt, book: Book): THREE.MeshPhysicalMaterial {
  const mat = coverMaterial(fallback, false, book)
  new THREE.TextureLoader().load(
    url,
    (t) => {
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      // The photo has dark margins and shows the book's own spine on the left; crop to the front board, then to the face aspect.
      const u0 = 0.17
      const v0 = 0.07
      let uw = 0.7
      let vh = 0.86
      const photoAspect = (uw * 3) / (vh * 4)
      if (photoAspect > aspect) uw = (aspect * vh * 4) / 3
      else vh = (uw * 3) / (4 * aspect)
      t.repeat.set(uw, vh)
      t.offset.set(u0 + (0.7 - uw) / 2, v0 + (0.86 - vh) / 2)
      mat.map = t
      mat.metalnessMap = null
      mat.metalness = 0
      mat.roughnessMap = null
      mat.bumpMap = null
      mat.sheen = 0
      mat.roughness = 0.62
      mat.clearcoat = 0.45
      mat.clearcoatRoughness = 0.35
      mat.envMapIntensity = 0.5
      mat.needsUpdate = true
    },
    undefined,
    () => console.warn(`[press] cover image failed to load: ${url} — keeping the procedural cover`),
  )
  return mat
}

// ---------------------------------------------------------------------------
// One-per-frame generation queue
// ---------------------------------------------------------------------------
const queue: (() => void)[] = []
let pumping = false
function pump() {
  if (pumping) return
  pumping = true
  const step = () => {
    const job = queue.shift()
    if (job) job()
    if (queue.length) requestAnimationFrame(step)
    else pumping = false
  }
  requestAnimationFrame(step)
}
/** Run a canvas-painting job on its own frame, so a burst of books never stalls scrolling. */
export function enqueue(job: () => void) {
  queue.push(job)
  pump()
}

export interface BookMaterials {
  cover: THREE.Material
  back: THREE.Material
  spine: THREE.Material
  boardEdge: THREE.Material
  inner: THREE.Material
  pages: THREE.Material
  /** The strip in the joint beside the spine. */
  hinge: THREE.Material
  /** Fore-edge of the boards: the cloth turn-in, or the jacket folded round. */
  edgeWrap: THREE.Material
  headband: THREE.Material
  ribbon: THREE.Material | null
  jacket: boolean
  all: THREE.Material[]
}

const headbandTexture = (() => {
  let t: THREE.CanvasTexture | null = null
  return () => {
    if (!t) {
      // Two silks wound in turn: white takes the material colour, grey a darker one.
      const c = document.createElement('canvas')
      c.width = 4
      c.height = 8
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 4, 8)
      ctx.fillStyle = '#5c5c5c'
      ctx.fillRect(0, 4, 4, 4)
      t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(1, 9)
      t.magFilter = THREE.NearestFilter
    }
    return t
  }
})()

export function useBookMaterials(book: Book, dims: BookDims, wanted: boolean): BookMaterials {
  const shared = useMemo(() => {
    const th = book.theme
    const jacket = th.binding === 'jacket'
    // Head and tail of the boards: the cloth turn-in, or the plain case under a jacket (a darker tone of it).
    const boardEdge = new THREE.MeshPhysicalMaterial({ color: th.palette[1], roughness: 0.92, sheen: 0.3, sheenRoughness: 0.6, transparent: true })
    const edgeWrap = jacket ? new THREE.MeshPhysicalMaterial({ color: th.palette[0], roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.6, transparent: true }) : boardEdge
    const hinge = jacket ? new THREE.MeshPhysicalMaterial({ color: th.palette[0], roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.5, transparent: true }) : boardEdge
    const inner = new THREE.MeshStandardMaterial({ color: '#efe8d8', roughness: 0.95, transparent: true })
    const pages =
      th.edges === 'gilt'
        ? new THREE.MeshStandardMaterial({ map: pagesTexture(), color: th.edgeColor, metalness: 0.88, roughness: 0.36, envMapIntensity: 1.1, transparent: true })
        : new THREE.MeshStandardMaterial({ map: pagesTexture(), color: th.edgeColor, roughness: 0.9, transparent: true })
    const headband = new THREE.MeshStandardMaterial({ map: headbandTexture(), color: th.ribbon ?? (th.light ? th.palette[3] : th.foil), roughness: 0.7, transparent: true })
    const ribbon = th.ribbon ? new THREE.MeshPhysicalMaterial({ color: th.ribbon, roughness: 0.55, sheen: 0.8, sheenRoughness: 0.35, side: THREE.DoubleSide, transparent: true }) : null
    const cloth = new THREE.MeshPhysicalMaterial({ color: th.palette[0], ...finishFor(book) })
    return { boardEdge, edgeWrap, hinge, inner, pages, headband, ribbon, cloth, jacket }
  }, [book])
  const [art, setArt] = useState<{ cover: THREE.Material; back: THREE.Material; spine: THREE.Material } | null>(null)

  useEffect(() => {
    if (!wanted || art) return
    let alive = true
    enqueue(() => {
      if (!alive) return
      const aspect = dims.W / dims.L
      const coverArt = drawCover(book.title, book.imprint, book.theme, book.seed, aspect)
      const image = COVER_IMAGES[book.id]
      const cover = image ? imageCoverMaterial(image, aspect, coverArt, book) : coverMaterial(coverArt, false, book)
      // Back board: same cloth/marble, no text — reuse the pre-text art.
      const back = coverMaterial(coverArt.plain, false, book)
      // The spine is a half-cylinder squashed to 38% depth: its unrolled width is ≈1.14 T, so draw the art for that, not for T.
      const spine = coverMaterial(drawSpine(book.title, book.imprint, book.theme, book.seed, dims.L / (SPINE_ARC * dims.T)), true, book)
      spine.envMapIntensity *= 0.75
      setArt({ cover, back, spine })
    })
    return () => {
      alive = false
    }
  }, [wanted, art, book, dims.W, dims.L, dims.T])

  // Free the textures when the book leaves the scene (each cover is several megabytes on the GPU).
  const artRef = useRef(art)
  artRef.current = art
  useEffect(
    () => () => {
      const a = artRef.current
      for (const m of a ? [a.cover, a.back, a.spine] : []) disposeMaterial(m)
      // The page-edge and headband textures are shared: dispose the materials, keep the textures.
      for (const m of new Set<THREE.Material | null>([shared.boardEdge, shared.edgeWrap, shared.hinge, shared.inner, shared.cloth, shared.pages, shared.headband, shared.ribbon])) m?.dispose()
    },
    [shared],
  )

  return useMemo(() => {
    const cover = art?.cover ?? shared.cloth
    const back = art?.back ?? shared.cloth
    const spine = art?.spine ?? shared.cloth
    const { boardEdge, edgeWrap, hinge, inner, pages, headband, ribbon, jacket } = shared
    const all = [...new Set<THREE.Material>([cover, back, spine, boardEdge, edgeWrap, hinge, inner, pages, headband, ...(ribbon ? [ribbon] : [])])]
    return { cover, back, spine, boardEdge, edgeWrap, hinge, inner, pages, headband, ribbon, jacket, all }
  }, [art, shared])
}

function disposeMaterial(m: THREE.Material) {
  const pm = m as THREE.MeshPhysicalMaterial
  pm.map?.dispose()
  pm.metalnessMap?.dispose()
  pm.roughnessMap?.dispose() // also the bump map: one texture serves both
  m.dispose()
}

// ---------------------------------------------------------------------------
// Geometry — shared by every book (all books have the same size)
// ---------------------------------------------------------------------------
interface BookGeometry {
  board: THREE.BufferGeometry
  hinge: THREE.BufferGeometry
  pages: THREE.BufferGeometry
  spine: THREE.BufferGeometry
  /** Half-disc closing the spine at the head (flip for the tail). */
  cap: THREE.BufferGeometry
  headband: THREE.BufferGeometry
  ribbon: THREE.BufferGeometry
  pagesL: number
  pagesT: number
  boardL: number
  boardT: number
  over: number
  hingeW: number
  boardW: number
}

const geoCache = new Map<string, BookGeometry>()

/**
 * Remap the UVs of one box face from vertex position, so the cover art is cropped
 * to the board (the hinge strip takes the first `uStart` of the width): u ∈ [uStart, 1].
 */
function cropFaceUv(geo: THREE.BufferGeometry, groupIndex: number, width: number, height: number, uStart: number) {
  const g = geo.groups[groupIndex]
  if (!g) return
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = g.start; i < g.start + g.count; i++) {
    const u = (pos.getX(i) + width / 2) / width
    const v = (pos.getY(i) + height / 2) / height
    uv.setXY(i, uStart + u * (1 - uStart), v)
  }
  uv.needsUpdate = true
}

/**
 * The page block. A rounded-and-backed book has a hollow fore-edge: the middle
 * leaves sit further in than the outer ones. The page lines run across the
 * thickness on every face (v = position through the block).
 */
function pageBlock(w: number, l: number, t: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, l, t, 1, 1, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  const dip = t * 0.085
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i) / (t / 2)
    if (pos.getX(i) > w / 2 - 1e-6) pos.setX(i, w / 2 - dip * (1 - z * z))
    uv.setXY(i, 0.5, (z + 1) / 2)
  }
  pos.needsUpdate = true
  uv.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

/** A ribbon marker hanging from the tail, cut to a swallowtail. Origin at its top edge. */
function ribbonGeometry(w: number, l: number): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(-w / 2, 0)
  s.lineTo(w / 2, 0)
  s.lineTo(w / 2, -l)
  s.lineTo(0, -l + w * 0.7)
  s.lineTo(-w / 2, -l)
  s.closePath()
  return new THREE.ShapeGeometry(s)
}

export function bookGeometry({ W, L, T }: BookDims): BookGeometry {
  const key = `${W.toFixed(4)}|${L.toFixed(4)}|${T.toFixed(4)}`
  const hit = geoCache.get(key)
  if (hit) return hit
  // All books share one size, so only the current size is worth keeping: free
  // the previous one instead of leaking a set of GPU buffers per resize step.
  for (const old of geoCache.values()) {
    old.board.dispose()
    old.hinge.dispose()
    old.pages.dispose()
    old.spine.dispose()
    old.cap.dispose()
    old.headband.dispose()
    old.ribbon.dispose()
  }
  geoCache.clear()
  const boardT = T * 0.075
  const over = L * 0.012
  const hingeW = W * HINGE_FRAC
  const boardW = W - hingeW
  const boardL = L + over * 2
  const pagesT = T - boardT * 2
  const pagesW = W - over
  const pagesL = L - over * 2
  const board = new RoundedBoxGeometry(boardW, boardL, boardT, 2, Math.min(boardT * 0.48, L * 0.006))
  cropFaceUv(board, 4, boardW, boardL, HINGE_FRAC) // +z: front cover art
  cropFaceUv(board, 5, boardW, boardL, 0) // −z: back board art (plain)
  const hinge = new THREE.BoxGeometry(hingeW, boardL, boardT * 0.55)
  const pages = pageBlock(pagesW, pagesL, pagesT)
  const spine = new THREE.CylinderGeometry(T / 2, T / 2, boardL, 32, 1, true, Math.PI, Math.PI)
  // Half-disc on the −x side, laid flat with its face up: closes the open end of the spine.
  const cap = new THREE.CircleGeometry(T / 2, 24, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2)
  const headband = new THREE.CylinderGeometry(boardT * 0.6, boardT * 0.6, pagesT * 0.97, 12, 1).rotateX(Math.PI / 2)
  const ribbon = ribbonGeometry(T * 0.085, L * 0.085)
  const out = { board, hinge, pages, spine, cap, headband, ribbon, pagesL, pagesT, boardL, boardT, over, hingeW, boardW }
  geoCache.set(key, out)
  return out
}

const BookModel = forwardRef<THREE.Group, Props & { materials: BookMaterials }>(function BookModel({ dims, materials: m }, ref) {
  const { W, L, T } = dims
  const g = useMemo(() => bookGeometry({ W, L, T }), [W, L, T])
  const { boardT, over, hingeW, pagesL, boardL } = g
  const boardZ = T / 2 - boardT / 2
  // The joint: a real groove in cloth, only a soft crease under a jacket.
  const hingeZ = T / 2 - boardT / 2 - boardT * (m.jacket ? 0.16 : 0.42)
  const capY = boardL / 2 - boardT * 0.3
  const bandX = -W / 2 + boardT * 0.75
  const bandY = pagesL / 2 + boardT * 0.12
  // Board faces: fore-edge and joint edge wrap, head and tail show the case, then the outside and the inside.
  const edges = [m.edgeWrap, m.edgeWrap, m.boardEdge, m.boardEdge]

  return (
    <group ref={ref}>
      {/* front board (shifted right by the hinge strip) */}
      <mesh position={[hingeW / 2, 0, boardZ]} geometry={g.board} material={[...edges, m.cover, m.inner]} castShadow receiveShadow />
      <mesh position={[-W / 2 + hingeW / 2, 0, hingeZ]} geometry={g.hinge} material={m.hinge} receiveShadow />
      {/* back board */}
      <mesh position={[hingeW / 2, 0, -boardZ]} geometry={g.board} material={[...edges, m.inner, m.back]} castShadow receiveShadow />
      <mesh position={[-W / 2 + hingeW / 2, 0, -hingeZ]} geometry={g.hinge} material={m.hinge} receiveShadow />
      {/* page block */}
      <mesh position={[-over / 2, 0, 0]} geometry={g.pages} material={[m.pages, m.inner, m.pages, m.pages, m.inner, m.inner]} castShadow />
      {/* spine, closed at head and tail */}
      <mesh position={[-W / 2, 0, 0]} scale={[0.38, 1, 1]} geometry={g.spine} material={m.spine} castShadow />
      <mesh position={[-W / 2, capY, 0]} scale={[0.38, 1, 1]} geometry={g.cap} material={m.hinge} />
      <mesh position={[-W / 2, -capY, 0]} scale={[0.38, -1, 1]} geometry={g.cap} material={m.hinge} />
      {/* headbands */}
      <mesh position={[bandX, bandY, 0]} geometry={g.headband} material={m.headband} />
      <mesh position={[bandX, -bandY, 0]} geometry={g.headband} material={m.headband} />
      {/* ribbon marker, out of the tail */}
      {m.ribbon && <mesh position={[-W * 0.2, -pagesL / 2 + L * 0.012, T * 0.07]} rotation={[0.1, 0, 0.05]} geometry={g.ribbon} material={m.ribbon} />}
    </group>
  )
})

export default BookModel
