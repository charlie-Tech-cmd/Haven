import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

/* Next.js requires metadata and viewport exports in the root layout module. */
/* oxlint-disable react/only-export-components */
export const metadata: Metadata = {
  title: 'Haven Kitchen Concept',
  description: 'Explore the Haven Kitchen Concept menu.',
  applicationName: 'Haven',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico' },
    ],
    apple: '/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#18332c',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
