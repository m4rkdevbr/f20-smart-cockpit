// BMW 116i F20 (5 portas, Alpine White) modelado proceduralmente em three.js a partir das medidas reais:
// 4,32 m × 1,765 m × 1,42 m · entre-eixos 2,69 m · pneus 205/55 R16.
// A carroceria é um "loft": seções transversais (superelipses) ao longo do comprimento, seguindo perfis de
// largura, linha do capô/cintura e altura do teto. Eixos: X = frente, Y = esquerda, Z = para cima.
// Estados: faróis (angel eyes + lanternas + fachos no chão), portas (painéis abrindo), porta-malas (tampa levantando).
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Telemetry } from '../types'
import { AXLES, BELT, SILHOUETTE, TEX_HEIGHT_M, WHEEL_R as PHOTO_WHEEL_R } from './f20Profile'

type Tbl = [number, number][]
const lerpT = (t: Tbl, x: number) => {
  if (x <= t[0][0]) return t[0][1]
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) }
  return t[t.length - 1][1]
}

// ───────── Perfis (metros) ─────────
// Altura/comprimento vêm do PERFIL REAL extraído da foto lateral (f20Profile.ts); largura da vista superior.
const FRONT_AXLE = AXLES.front, REAR_AXLE = AXLES.rear, WHEEL_R = PHOTO_WHEEL_R, TRACK = 1.53
const HALF_W: Tbl = [[-2.16, 0.6], [-2.12, 0.76], [-2.0, 0.85], [-1.6, 0.882], [-0.6, 0.875], [0.6, 0.868], [1.3, 0.86], [1.8, 0.83], [2.02, 0.75], [2.12, 0.64], [2.16, 0.5]]
const Z_BOT_BASE: Tbl = [[-2.16, 0.4], [-2.06, 0.24], [-1.9, 0.2], [1.9, 0.19], [2.06, 0.26], [2.16, 0.42]]
const CABIN_FRONT = 0.74, CABIN_REAR = -2.03 // base da coluna A … fim do vidro traseiro (medidos na foto)
const sil = (x: number) => lerpT(SILHOUETTE, x)
const beltAt = (x: number) => {
  const b0 = BELT[0], b1 = BELT[BELT.length - 1]
  if (x >= b0[0] && x <= b1[0]) return lerpT(BELT, x)
  if (x > b1[0]) return b1[1]
  // atrás da coluna C a cintura desce até a base do vidro traseiro
  const zEnd = sil(CABIN_REAR) - 0.03
  return b0[1] + ((zEnd - b0[1]) * (b0[0] - x)) / (b0[0] - CABIN_REAR)
}
/** topo da carroceria: capô/tampa traseira = silhueta; na cabine = linha de cintura */
const zTop = (x: number) => (x > CABIN_REAR && x < CABIN_FRONT ? Math.min(sil(x), beltAt(x)) : sil(x))
const zRoof = (x: number) => sil(x)
const ARCH_R = 0.36 // raio da caixa de roda medido na foto
function zBottom(x: number) {
  let zb = lerpT(Z_BOT_BASE, x)
  for (const ax of [FRONT_AXLE, REAR_AXLE]) {
    const d = Math.abs(x - ax)
    if (d < ARCH_R) zb = Math.max(zb, WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - d * d)) // caixa de roda
  }
  return zb
}

/** Superelipse com largura variando da base (wb) ao topo (wt) — dá a "queda" das laterais (tumblehome). */
function loft(xs: number[], sec: (x: number) => { zb: number; zt: number; wb: number; wt: number }, K: number, n: number, color?: (x: number, y: number, z: number) => THREE.Color) {
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  xs.forEach((x) => {
    const { zb, zt, wb, wt } = sec(x)
    const zc = (zb + zt) / 2, hh = Math.max(0.005, (zt - zb) / 2)
    for (let k = 0; k < K; k++) {
      const th = (k / K) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th)
      const ey = Math.sign(c) * Math.abs(c) ** (2 / n), ez = Math.sign(s) * Math.abs(s) ** (2 / n)
      const z = zc + hh * ez, f = (z - zb) / (zt - zb || 1)
      const y = (wb + (wt - wb) * f) * ey
      pos.push(x, y, z)
      if (color) { const cc = color(x, y, z); col.push(cc.r, cc.g, cc.b) }
    }
  })
  const S = xs.length
  for (let i = 0; i < S - 1; i++) for (let k = 0; k < K; k++) {
    const a = i * K + k, b = i * K + ((k + 1) % K), c = (i + 1) * K + k, d = (i + 1) * K + ((k + 1) % K)
    idx.push(a, c, b, b, c, d)
  }
  // tampas nas pontas
  for (const [i, flip] of [[0, true], [S - 1, false]] as const) {
    let cx = 0, cy = 0, cz = 0
    for (let k = 0; k < K; k++) { cx += pos[(i * K + k) * 3]; cy += pos[(i * K + k) * 3 + 1]; cz += pos[(i * K + k) * 3 + 2] }
    const center = pos.length / 3
    pos.push(cx / K, cy / K, cz / K)
    if (color) { const cc = color(cx / K, cy / K, cz / K); col.push(cc.r, cc.g, cc.b) }
    for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + ((k + 1) % K); flip ? idx.push(center, b, a) : idx.push(center, a, b) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
/** Loft a partir de um anel de pontos [y, z] por estação (mesmo nº de pontos em todas). */
function loftRing(xs: number[], ring: (x: number) => [number, number][], color: (x: number, y: number, z: number) => THREE.Color) {
  const pos: number[] = [], col: number[] = [], idx: number[] = []
  let K = 0
  xs.forEach((x) => { const r = ring(x); K = r.length; r.forEach(([y, z]) => { pos.push(x, y, z); const c = color(x, y, z); col.push(c.r, c.g, c.b) }) })
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < K; k++) {
    const a = i * K + k, b = i * K + ((k + 1) % K), c = (i + 1) * K + k, d = (i + 1) * K + ((k + 1) % K)
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

const stations = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (1 - Math.cos((Math.PI * i) / (n - 1)))) / 2)

/** UV planar a partir da foto lateral: u ao longo do comprimento, v na altura (solo = 0). */
function sideUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (2.162 - p.getX(i)) / 4.324; uv[i * 2 + 1] = p.getZ(i) / TEX_HEIGHT_M }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}
/** Separa as faces laterais (normal apontando para ±Y) num grupo de material próprio — onde a foto é projetada. */
function splitSides(g: THREE.BufferGeometry, threshold: number) {
  const idx = g.index!.array, n = g.attributes.normal as THREE.BufferAttribute
  const other: number[] = [], side: number[] = []
  for (let i = 0; i < idx.length; i += 3) {
    const ny = (n.getY(idx[i]) + n.getY(idx[i + 1]) + n.getY(idx[i + 2])) / 3
    ;(Math.abs(ny) > threshold ? side : other).push(idx[i], idx[i + 1], idx[i + 2])
  }
  g.setIndex([...other, ...side]); g.clearGroups()
  g.addGroup(0, other.length, 0); g.addGroup(other.length, side.length, 1)
}

/** Projeta as 3 fotos na carroceria: lateral (|ny| alto), frente (nx>0 na dianteira) e traseira (nx<0 na traseira).
 *  Vira geometria não-indexada (cada face com seus UVs) mantendo as normais suaves. Grupos: 0 pintura · 1 lateral · 2 frente · 3 traseira */
function projectPhotos(g: THREE.BufferGeometry) {
  const ng = g.toNonIndexed()
  const p = ng.attributes.position as THREE.BufferAttribute, n = ng.attributes.normal as THREE.BufferAttribute
  const B = [0, 1, 2, 3].map(() => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[] }))
  const cl = (v: number) => Math.max(0, Math.min(1, v))
  for (let f = 0; f < p.count; f += 3) {
    let nx = 0, ny = 0, cx = 0
    for (let k = 0; k < 3; k++) { nx += n.getX(f + k); ny += n.getY(f + k); cx += p.getX(f + k) }
    nx /= 3; ny /= 3; cx /= 3
    const c = Math.abs(ny) > 0.55 ? 1 : nx > 0.35 && cx > 1.4 ? 2 : nx < -0.35 && cx < -1.7 ? 3 : 0
    for (let k = 0; k < 3; k++) {
      const x = p.getX(f + k), y = p.getY(f + k), z = p.getZ(f + k), hw = lerpT(HALF_W, x)
      B[c].pos.push(x, y, z); B[c].nor.push(n.getX(f + k), n.getY(f + k), n.getZ(f + k))
      if (c === 1) B[c].uv.push((2.162 - x) / 4.324, z / TEX_HEIGHT_M)
      else if (c === 2) B[c].uv.push(cl(0.5 + y / (2 * hw)), cl((z - 0.25) / 0.55))   // frente: para-choque (0,25 m) → borda do capô (0,80 m)
      else if (c === 3) B[c].uv.push(cl(0.5 - y / (2 * hw)), cl((z - 0.3) / 0.73))    // traseira: para-choque (0,30 m) → base do vidro (1,03 m)
      else B[c].uv.push(0, 0)
    }
  }
  const out = new THREE.BufferGeometry()
  const cat = (key: 'pos' | 'nor' | 'uv') => B.flatMap((b) => b[key])
  out.setAttribute('position', new THREE.Float32BufferAttribute(cat('pos'), 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(cat('nor'), 3))
  out.setAttribute('uv', new THREE.Float32BufferAttribute(cat('uv'), 2))
  let start = 0
  B.forEach((b, i) => { const cnt = b.pos.length / 3; out.addGroup(start, cnt, i); start += cnt })
  return out
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  draw(cv.getContext('2d')!)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

function buildCar(amb: string) {
  const car = new THREE.Group()
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xf1f3f5, metalness: 0.05, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 })
  const glassPaint = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 })
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.6 })
  const trim = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.35, metalness: 0.3 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd9dee5, metalness: 1, roughness: 0.15 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.92 })
  const alloy = new THREE.MeshStandardMaterial({ color: 0xb9c0c9, metalness: 0.9, roughness: 0.28 })

  // Textura: a foto lateral real do F20 projetada nas laterais da carroceria, da cabine e nas rodas
  const sideTex = new THREE.TextureLoader().load('/f20-side.png')
  sideTex.colorSpace = THREE.SRGBColorSpace; sideTex.anisotropy = 4
  const sidePaint = new THREE.MeshPhysicalMaterial({ map: sideTex, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.45 })
  const sideGlass = new THREE.MeshPhysicalMaterial({ map: sideTex, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.5 })

  // Carroceria
  const bodyGeo = loft(stations(-2.16, 2.16, 140), (x) => ({ zb: zBottom(x), zt: zTop(x), wb: lerpT(HALF_W, x), wt: lerpT(HALF_W, x) * 0.94 }), 72, 5.0)
  const photoMat = (url: string) => {
    const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.15, envMapIntensity: 0.45 })
  }
  const body = new THREE.Mesh(projectPhotos(bodyGeo), [paint, sidePaint, photoMat('/f20-front.jpg'), photoMat('/f20-rear.jpg')])
  car.add(body)

  // Cabine: vidros escuros + teto na cor da carroceria (cores por vértice)
  const GLASS = new THREE.Color(0x0a0f17), WHITE = new THREE.Color(0xf1f3f5)
  const cabinRing = (x: number): [number, number][] => {
    const w = lerpT(HALF_W, x), zb = zTop(x) - 0.04, zt = zRoof(x)
    const wb = w * 0.9, wt = Math.max(0.2, w - 0.27), crown = Math.min(0.045, (zt - zb) * 0.3)
    const pts: [number, number][] = []
    for (let i = 0; i <= 8; i++) { const f = i / 8; pts.push([-(wb + (wt - wb) * f ** 0.85), zb + (zt - crown - zb) * f]) }      // lateral esquerda
    for (let i = 1; i < 16; i++) { const yy = -wt + (2 * wt * i) / 16; pts.push([yy, zt - crown * (yy / wt) ** 2]) }          // teto
    for (let i = 8; i >= 0; i--) { const f = i / 8; pts.push([wb + (wt - wb) * f ** 0.85, zb + (zt - crown - zb) * f]) }       // lateral direita
    for (let i = 1; i < 6; i++) pts.push([wb - (2 * wb * i) / 6, zb])                                                     // fundo
    return pts
  }
  const cabin = loftRing(stations(CABIN_REAR, CABIN_FRONT + 0.25, 90), cabinRing, (x, y, z) => {
    const roofZ = zRoof(x), w = lerpT(HALF_W, x), wt = Math.max(0.2, w - 0.27)
    if (z < beltAt(x) + 0.012) return WHITE // abaixo da cintura é lataria
    return x > -1.72 && x < 0.12 && z > roofZ - 0.05 && Math.abs(y) < wt * 0.92 ? WHITE : GLASS
  })
  sideUV(cabin); splitSides(cabin, 0.3)
  car.add(new THREE.Mesh(cabin, [glassPaint, sideGlass]))
  // antena barbatana
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 12), trim); fin.position.set(-1.4, 0, 1.44); fin.scale.set(2.2, 0.7, 1); fin.rotation.y = 0.5; car.add(fin)

  // Caixas de roda (forro preto) + rodas
  for (const ax of [FRONT_AXLE, REAR_AXLE]) {
    // meia-cilindro superior (theta -90°…90° = metade de cima): forro preto atrás da roda
    const liner = new THREE.Mesh(new THREE.CylinderGeometry(ARCH_R - 0.01, ARCH_R - 0.01, 1.66, 28, 1, true, -Math.PI / 2, Math.PI), black)
    liner.material = black.clone(); (liner.material as THREE.MeshStandardMaterial).side = THREE.BackSide
    liner.position.set(ax, 0, WHEEL_R); liner.rotation.z = 0; car.add(liner)
    for (const side of [1, -1]) {
      const wheel = new THREE.Group()
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.2, 36), rubber)
      wheel.add(tire)
      // face externa: disco com UV apontando para a roda da foto (aro real)
      const face = new THREE.CircleGeometry(WHEEL_R, 48)
      const fp = face.attributes.position as THREE.BufferAttribute, fuv = face.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < fp.count; i++) {
        // lado esquerdo gira -90° em X (y local → −z do mundo); lado direito +90° (y local → +z)
        const dx = fp.getX(i), dz = side > 0 ? -fp.getY(i) : fp.getY(i)
        fuv.setXY(i, (2.162 - (ax + dx)) / 4.324, (WHEEL_R + dz) / TEX_HEIGHT_M)
      }
      const disc = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.4, metalness: 0.35 }))
      disc.rotation.x = side > 0 ? -Math.PI / 2 : Math.PI / 2 // normal para fora (±Y)
      disc.position.y = side * 0.102
      wheel.add(disc)
      wheel.position.set(ax, side * (TRACK / 2), WHEEL_R)
      car.add(wheel)
    }
  }

  // Grade, faróis, lanternas e retrovisores agora vêm das fotos projetadas.
  // Luzes: brilhos (sprites aditivos) exatamente sobre os faróis/lanternas das fotos — acendem com os faróis.
  const glowTex = (rgb: string) => canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 2, 64, 64, 62)
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, `rgba(${rgb},0.85)`); g.addColorStop(1, `rgba(${rgb},0)`)
    c.fillStyle = g; c.fillRect(0, 0, 128, 128)
  })
  const headGlow = new THREE.SpriteMaterial({ map: glowTex('140,200,255'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })
  const tailGlow = new THREE.SpriteMaterial({ map: glowTex('255,40,50'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })
  for (const s of [1, -1]) {
    for (const dy of [0.44, 0.6]) { const h = new THREE.Sprite(headGlow); h.position.set(2.13, s * dy, 0.7); h.scale.set(0.3, 0.3, 1); car.add(h) }
    const tl = new THREE.Sprite(tailGlow); tl.position.set(-2.18, s * 0.6, 0.86); tl.scale.set(0.42, 0.3, 1); car.add(tl)
  }
  const angel = new THREE.MeshStandardMaterial() // mantidos para compatibilidade do laço de animação
  const tailMat = new THREE.MeshStandardMaterial()

  // Fachos dos faróis no chão
  const beamTex = canvasTex(64, 256, (c) => { const g = c.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, 'rgba(215,235,255,0.75)'); g.addColorStop(0.6, 'rgba(150,200,255,0.18)'); g.addColorStop(1, 'rgba(150,200,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 256) })
  const beams = new THREE.Group()
  for (const s of [1, -1]) {
    const shape = new THREE.Shape(); shape.moveTo(0, -0.08); shape.lineTo(3.6, -0.9); shape.lineTo(3.6, 0.9); shape.lineTo(0, 0.08); shape.lineTo(0, -0.08)
    const geo = new THREE.ShapeGeometry(shape)
    const uv = geo.attributes.uv as THREE.BufferAttribute, p = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + p.getY(i) / 2, 1 - p.getX(i) / 3.6)
    const beam = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    beam.position.set(2.1, s * 0.52, 0.012); beam.rotation.z = s * 0.06; beams.add(beam)
  }
  car.add(beams)

  // Portas (painéis vermelhos que abrem na dobradiça) — dianteira 1,05 m, traseira 0,72 m
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2030, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 })
  const doors: Record<string, THREE.Group> = {}
  for (const [k, x0, len, s] of [['fl', 0.5, 1.05, 1], ['rl', -0.57, 0.72, 1], ['fr', 0.5, 1.05, -1], ['rr', -0.57, 0.72, -1]] as const) {
    const pivot = new THREE.Group(); pivot.position.set(x0, s * 0.9, 0.42)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.6), doorMat); panel.position.set(-len / 2, 0, 0.3); pivot.add(panel)
    pivot.visible = false; car.add(pivot); doors[k] = pivot
  }
  // Tampa traseira (dobradiça na traseira do teto)
  const hatch = new THREE.Group(); hatch.position.set(-1.5, 0, 1.41)
  const hatchPanel = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.32, 0.04), paint); hatchPanel.position.set(-0.42, 0, 0); hatch.add(hatchPanel)
  const hatchGlass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.045), trim); hatchGlass.position.set(-0.28, 0, 0.005); hatch.add(hatchGlass)
  hatch.add(new THREE.LineSegments(new THREE.EdgesGeometry(hatchPanel.geometry), new THREE.LineBasicMaterial({ color: 0xff4040 })).translateX(-0.42))
  hatch.visible = false; car.add(hatch)

  // Chão: brilho da luz ambiente + sombra de contato
  const ambRgb = amb.split(' ').map(Number)
  const floorTex = canvasTex(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, `rgba(${ambRgb.join(',')},0.35)`); g.addColorStop(0.55, `rgba(${ambRgb.join(',')},0.08)`); g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g; c.fillRect(0, 0, 256, 256)
    c.strokeStyle = 'rgba(255,255,255,0.06)'; for (let r = 18; r < 128; r += 18) { c.beginPath(); c.arc(128, 128, r, 0, Math.PI * 2); c.stroke() }
  })
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }))
  floor.position.z = 0.002
  const shadowTex = canvasTex(128, 64, (c) => { const g = c.createRadialGradient(64, 32, 4, 64, 32, 62); g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 64) })
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.4), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }))
  shadow.position.z = 0.005

  return { car, floor, shadow, angel, tailMat, headGlow, tailGlow, beams, doors, hatch }
}

export function BmwF20Model({ t }: { t: Telemetry }) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef(t)
  state.current = t

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    if (import.meta.env.DEV) (window as any).__scene = scene
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x0a0c10, 0.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 4, 6); scene.add(key)
    const rim = new THREE.DirectionalLight(0x8fbfff, 0.9); rim.position.set(-5, -3, 3); scene.add(rim)

    const amb = getComputedStyle(document.documentElement).getPropertyValue('--amb').trim() || '0 140 255'
    const m = buildCar(amb)
    scene.add(m.floor, m.shadow, m.car)

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50)
    camera.up.set(0, 0, 1)
    const view = { az: -1.1, el: 0.24, dist: 6.2, auto: true, t0: performance.now() }
    let idleTimer: ReturnType<typeof setTimeout> | undefined

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      view.dist = camera.aspect >= 1.9 ? 6.1 : 6.2 * Math.max(1, 1.6 / camera.aspect) // palco largo: aproxima; estreito: afasta
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = 'ResizeObserver' in window ? new ResizeObserver(resize) : null
    ro?.observe(el)

    // Arrastar para girar (horizontal) e inclinar (vertical)
    let drag: { x: number; y: number; az: number; el: number } | null = null
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, az: view.az, el: view.el }; view.auto = false; clearTimeout(idleTimer); el.setPointerCapture?.(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!drag) return
      view.az = drag.az - (e.clientX - drag.x) * 0.01
      view.el = Math.max(0.08, Math.min(0.9, drag.el + (e.clientY - drag.y) * 0.006))
    }
    const up = () => { drag = null; idleTimer = setTimeout(() => { view.auto = true; view.t0 = performance.now() - 0 }, 7000) }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)

    const doorAng: Record<string, number> = { fl: 0, rl: 0, fr: 0, rr: 0 }
    let hatchAng = 0, lightK = 0, raf = 0, last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (document.hidden || now - last < 1000 / 40) return // ~40 fps basta e poupa a GPU do tablet
      const dt = Math.min(0.1, (now - last) / 1000); last = now
      const s = state.current
      if (view.auto) view.az = -1.1 + Math.sin((now - view.t0) / 5200) * 0.6 // showroom: oscila em torno da vista 3/4 lateral
      camera.position.set(Math.cos(view.az) * Math.cos(view.el) * view.dist, Math.sin(view.az) * Math.cos(view.el) * view.dist, Math.sin(view.el) * view.dist + 0.55)
      camera.lookAt(0, 0, 0.62)
      // luzes
      lightK += ((s.lights ? 1 : 0) - lightK) * Math.min(1, dt * 6)
      m.angel.emissiveIntensity = lightK * 3.2
      m.tailMat.emissiveIntensity = 0.15 + lightK * 2.2
      m.headGlow.opacity = lightK
      m.tailGlow.opacity = lightK * 0.9
      m.beams.visible = lightK > 0.02
      m.beams.children.forEach((b) => (((b as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = lightK))
      // portas e tampa traseira
      for (const k of ['fl', 'rl', 'fr', 'rr'] as const) {
        const target = s.doors[k] ? 1 : 0
        doorAng[k] += (target - doorAng[k]) * Math.min(1, dt * 5)
        const p = m.doors[k]; p.visible = doorAng[k] > 0.01
        p.rotation.z = (k.endsWith('l') ? 1 : -1) * doorAng[k] * 1.0
      }
      hatchAng += ((s.doors.trunk ? 1 : 0) - hatchAng) * Math.min(1, dt * 4)
      m.hatch.visible = hatchAng > 0.01
      // fechada: acompanha o vidro traseiro (~35° para baixo); aberta: levanta ~30° acima da horizontal
      m.hatch.rotation.y = -0.62 + hatchAng * 1.15
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf); clearTimeout(idleTimer); ro?.disconnect()
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        mesh.geometry?.dispose?.()
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
        ;(Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((mm) => { (mm as any).map?.dispose?.(); mm.dispose() })
      })
      pmrem.dispose(); renderer.dispose(); el.removeChild(renderer.domElement)
    }
  }, [])

  return <div ref={host} className="h-full w-full touch-none" style={{ cursor: 'grab' }} />
}

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}
