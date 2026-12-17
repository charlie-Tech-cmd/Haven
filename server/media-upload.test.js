import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveMediaFile, validateMediaFile } from './media-upload.js'
import { createMediaStorage } from './media-storage.js'

function jpegBuffer() {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
}

test('menu media validates file signatures and saves durable files', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'haven-media-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const file = {
    mimetype: 'image/jpeg',
    size: 6,
    buffer: jpegBuffer(),
  }

  assert.deepEqual(
    validateMediaFile(file, {
      imageBytes: 20 * 1024 * 1024,
      videoBytes: 50 * 1024 * 1024,
    }),
    { extension: 'jpg', kind: 'image' },
  )

  const saved = saveMediaFile({
    file,
    mediaDirectory: directory,
    imageBytes: 20 * 1024 * 1024,
    videoBytes: 50 * 1024 * 1024,
  })
  assert.match(saved.mediaUrl, /^\/media\/[a-f0-9-]+\.jpg$/)
  assert.deepEqual(
    readFileSync(join(directory, saved.filename)),
    jpegBuffer(),
  )
})

test('menu media rejects invalid signatures and oversized images', () => {
  assert.throws(
    () =>
      validateMediaFile(
        {
          mimetype: 'image/png',
          size: 4,
          buffer: Buffer.from('fake'),
        },
        {
          imageBytes: 20 * 1024 * 1024,
          videoBytes: 50 * 1024 * 1024,
        },
      ),
    /image content is invalid/,
  )
  assert.throws(
    () =>
      validateMediaFile(
        {
          mimetype: 'image/jpeg',
          size: 5,
          buffer: jpegBuffer(),
        },
        {
          imageBytes: 4,
          videoBytes: 50 * 1024 * 1024,
        },
      ),
    /size limit/,
  )
})

test('S3 media storage uploads validated files to a public object URL', async () => {
  const sent = []
  const storage = createMediaStorage({
    env: {
      HAVEN_MEDIA_STORAGE_BACKEND: 's3',
      HAVEN_S3_BUCKET: 'haven-media',
      HAVEN_S3_PUBLIC_BASE_URL: 'https://media.example.test',
    },
    mediaDirectory: '/unused',
    imageBytes: 20 * 1024 * 1024,
    videoBytes: 50 * 1024 * 1024,
    s3Client: {
      async send(command) {
        sent.push(command.input)
      },
    },
  })

  const result = await storage.save({
    mimetype: 'image/jpeg',
    size: 6,
    buffer: jpegBuffer(),
  })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].Bucket, 'haven-media')
  assert.equal(sent[0].ContentType, 'image/jpeg')
  assert.match(result.mediaUrl, /^https:\/\/media\.example\.test\/menu\/.+\.jpg$/)
})
