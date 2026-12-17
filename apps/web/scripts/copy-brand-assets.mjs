import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const sourceDirectory = resolve(scriptDirectory, '../../../public')
const targetDirectory = resolve(scriptDirectory, '../public')
const assetNames = [
  'favicon.svg',
  'favicon.ico',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'apple-touch-icon.png',
  'android-chrome-192x192.png',
  'android-chrome-512x512.png',
  'haven-logo.svg',
  'haven-mark.svg',
  'manifest.webmanifest',
]

await mkdir(targetDirectory, { recursive: true })
await Promise.all(
  assetNames.map((name) =>
    copyFile(
      resolve(sourceDirectory, name),
      resolve(targetDirectory, name),
    ),
  ),
)
