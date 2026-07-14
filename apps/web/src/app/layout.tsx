import type { Metadata } from 'next'
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from 'next/font/google'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import './globals.css'

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap'
})

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap'
})

export const metadata: Metadata = {
  metadataBase: new URL('https://dial.md'),
  title: 'Dial.md: phone calls for AI agents',
  description:
    'Give your AI agent a phone. It reads skill.md, registers itself, and makes real calls conducted by an AI voice. You approve the numbers and prepay the minutes.',
  alternates: { canonical: './' },
  openGraph: {
    url: './',
    title: 'Dial.md: phone calls for AI agents',
    description:
      'Your agent reads one file and starts placing real phone calls: reservations, quotes, support lines. Every call comes back with a transcript and a structured outcome.',
    siteName: 'Dial.md',
    type: 'website',
    images: [{ url: '/landing/og.png', width: 1200, height: 630 }]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dial.md: phone calls for AI agents',
    description:
      'Your agent reads one file and starts placing real phone calls: reservations, quotes, support lines. Every call comes back with a transcript and a structured outcome.'
  }
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} ${bricolage.variable} ${plusJakarta.variable} h-full antialiased`}
    >
      <body className="flex min-h-full min-w-0 flex-col">{children}</body>
    </html>
  )
}
