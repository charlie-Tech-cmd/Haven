import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { randomUUID } from 'node:crypto'
import { saveMediaFile, validateMediaFile } from './media-upload.js'

function s3ClientFromEnvironment(env) {
  const region = env.HAVEN_S3_REGION ?? 'us-east-1'
  const endpoint = env.HAVEN_S3_ENDPOINT?.trim()
  const accessKeyId = env.HAVEN_S3_ACCESS_KEY_ID?.trim()
  const secretAccessKey = env.HAVEN_S3_SECRET_ACCESS_KEY?.trim()
  return new S3Client({
    region,
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle:
      env.HAVEN_S3_FORCE_PATH_STYLE?.toLowerCase() === 'true',
    ...(accessKeyId && secretAccessKey
      ? { credentials: { accessKeyId, secretAccessKey } }
      : {}),
  })
}

export function createMediaStorage({
  env,
  mediaDirectory,
  imageBytes,
  videoBytes,
  s3Client,
}) {
  const backend = env.HAVEN_MEDIA_STORAGE_BACKEND?.trim().toLowerCase() || 'local'
  if (backend === 'local') {
    return {
      async save(file) {
        return saveMediaFile({
          file,
          mediaDirectory,
          imageBytes,
          videoBytes,
        })
      },
    }
  }
  if (backend !== 's3') {
    throw new Error('HAVEN_MEDIA_STORAGE_BACKEND must be local or s3.')
  }

  const bucket = env.HAVEN_S3_BUCKET?.trim()
  const publicBaseUrl = env.HAVEN_S3_PUBLIC_BASE_URL?.trim()
  if (!bucket || !publicBaseUrl) {
    throw new Error(
      'HAVEN_S3_BUCKET and HAVEN_S3_PUBLIC_BASE_URL are required for S3 media.',
    )
  }
  const client = s3Client ?? s3ClientFromEnvironment(env)
  return {
    async save(file) {
      const validated = validateMediaFile(file, {
        imageBytes,
        videoBytes,
      })
      const filename = `menu/${randomUUID()}.${validated.extension}`
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: filename,
          Body: file.buffer,
          ContentType: file.mimetype,
          CacheControl: 'public,max-age=31536000,immutable',
        }),
      )
      return {
        filename,
        kind: validated.kind,
        mediaUrl: `${publicBaseUrl.replace(/\/$/, '')}/${filename}`,
      }
    },
  }
}
