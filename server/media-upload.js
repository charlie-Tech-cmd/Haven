import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const imageTypes = new Map([
  ['image/jpeg', { extension: 'jpg', signature: [0xff, 0xd8, 0xff] }],
  ['image/png', { extension: 'png', signature: [0x89, 0x50, 0x4e, 0x47] }],
  ['image/webp', { extension: 'webp', signature: [0x52, 0x49, 0x46, 0x46] }],
  ['image/gif', { extension: 'gif', signature: [0x47, 0x49, 0x46] }],
])

const videoTypes = new Map([
  ['video/mp4', { extension: 'mp4' }],
  ['video/webm', { extension: 'webm' }],
])

function startsWith(buffer, signature) {
  return signature.every((byte, index) => buffer[index] === byte)
}

function isWebP(buffer) {
  return (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  )
}

function isMp4(buffer) {
  return (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp'
  )
}

function isWebM(buffer) {
  return startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])
}

export function validateMediaFile(file, limits) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new Error('A media file is required.')
  }
  const image = imageTypes.get(file.mimetype)
  const video = videoTypes.get(file.mimetype)
  if (!image && !video) {
    throw new Error('Only JPEG, PNG, WebP, GIF, MP4 and WebM media are allowed.')
  }
  const isImage = Boolean(image)
  const maximumBytes = isImage ? limits.imageBytes : limits.videoBytes
  if (file.size > maximumBytes) {
    throw new Error(
      `Media exceeds the ${isImage ? 'image' : 'video'} size limit.`,
    )
  }

  if (image) {
    const validSignature =
      image.extension === 'webp'
        ? isWebP(file.buffer)
        : startsWith(file.buffer, image.signature)
    if (!validSignature) {
      throw new Error('The uploaded image content is invalid.')
    }
  } else {
    const validSignature =
      file.mimetype === 'video/mp4'
        ? isMp4(file.buffer)
        : isWebM(file.buffer)
    if (!validSignature) {
      throw new Error('The uploaded video content is invalid.')
    }
  }

  return {
    extension: image?.extension ?? video.extension,
    kind: isImage ? 'image' : 'video',
  }
}

export function saveMediaFile({
  file,
  mediaDirectory,
  imageBytes,
  videoBytes,
}) {
  const validated = validateMediaFile(file, {
    imageBytes,
    videoBytes,
  })
  mkdirSync(mediaDirectory, { recursive: true })
  const filename = `${randomUUID()}.${validated.extension}`
  writeFileSync(join(mediaDirectory, filename), file.buffer, {
    mode: 0o600,
    flag: 'wx',
  })
  return {
    filename,
    kind: validated.kind,
    mediaUrl: `/media/${filename}`,
  }
}
