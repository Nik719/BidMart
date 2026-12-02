import { api } from './api'

const MAX_SIDE = 1600
const QUALITY = 0.82

/**
 * Shrinks a phone photo to at most 1600 px on the long side and re-encodes it as JPEG before upload.
 * A 4 MB camera photo becomes about 250 KB, which matters on mobile data, and re-encoding drops the
 * EXIF metadata (including GPS location) that phones embed.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('This photo format isn’t supported. Use a JPEG or PNG photo.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process the photo.')
  ctx.fillStyle = '#fff' // transparent PNGs get a white background instead of black
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
  if (!blob) throw new Error('Could not process the photo.')
  return blob
}

/** Resizes and uploads one photo; returns its public URL. */
export async function uploadPhoto(file: File): Promise<string> {
  const blob = await preparePhoto(file)
  const { url } = await api.uploadPhoto(blob)
  return url
}
