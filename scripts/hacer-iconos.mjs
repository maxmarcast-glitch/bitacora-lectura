// Genera iconos PWA provisorios: cuadrado #1F5C55 con una "B" clara. Uso: node scripts/hacer-iconos.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const t = Buffer.from(type)
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, sum])
}

// "B" en una grilla 5x7
const B = ['11110', '10001', '10001', '11110', '10001', '10001', '11110']

function icono(size) {
  const bg = [0x1f, 0x5c, 0x55], fg = [0xf2, 0xf5, 0xf2]
  const celda = Math.floor(size / 12)
  const x0 = Math.floor((size - 5 * celda) / 2), y0 = Math.floor((size - 7 * celda) / 2)
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - x0) / celda), gy = Math.floor((y - y0) / celda)
      const on = x >= x0 && y >= y0 && gx < 5 && gy < 7 && B[gy][gx] === '1'
      const c = on ? fg : bg
      raw.set(c, y * (size * 3 + 1) + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const s of [192, 512]) writeFileSync(new URL(`../public/icon-${s}.png`, import.meta.url), icono(s))
