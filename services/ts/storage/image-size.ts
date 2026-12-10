// Reads an image's pixel dimensions from its header, without decoding it.
// Supports the upload types: JPEG, PNG and WebP (lossy, lossless, extended).

export interface ImageSize {
  width: number
  height: number
}

/** Refuse images no social platform accepts and that could exhaust memory when processed later. */
export const MAX_IMAGE_SIDE = 16_384
export const MAX_IMAGE_PIXELS = 100_000_000

function png(buf: Buffer): ImageSize | null {
  // Signature (8) + IHDR length (4) + "IHDR" (4) + width (4) + height (4).
  if (buf.length < 24 || buf.toString('latin1', 12, 16) !== 'IHDR') return null
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function jpeg(buf: Buffer): ImageSize | null {
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null
    const marker = buf[i + 1]!
    // Fill bytes and markers without a length.
    if (marker === 0xff) {
      i += 1
      continue
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    const length = buf.readUInt16BE(i + 2)
    if (length < 2) return null
    // Start-of-frame markers carry the size; C4 (DHT), C8 (JPG) and CC (DAC) do not.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    i += 2 + length
  }
  return null
}

function webp(buf: Buffer): ImageSize | null {
  if (buf.length < 30) return null
  const chunk = buf.toString('latin1', 12, 16)
  if (chunk === 'VP8 ') {
    // Lossy: frame tag (3) + start code 9D 01 2A, then 14-bit width and height.
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    if (buf[20] !== 0x2f) return null
    const bits = buf.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') {
    return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 }
  }
  return null
}

export function imageSize(buf: Buffer, mimeType: string): ImageSize | null {
  try {
    const size = mimeType === 'image/png' ? png(buf) : mimeType === 'image/jpeg' ? jpeg(buf) : mimeType === 'image/webp' ? webp(buf) : null
    return size && size.width > 0 && size.height > 0 ? size : null
  } catch {
    // A truncated header reads past the end of the buffer.
    return null
  }
}
