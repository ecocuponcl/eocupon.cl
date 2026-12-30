import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { SITE_URL } from '@/lib/site-url'
import { DEFAULT_OG_IMAGE, organizationJsonLd, websiteJsonLd } from '@/lib/seo'
import { JsonLd } from '@/components/json-ld'
import { OfflineBanner } from './offline-banner'
import { PwaInit } from './pwa-init'
import './globals.css'

const geist = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  // Necesario para que `alternates.canonical` relativo se resuelva a una URL absoluta.
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Ecocupon - Cupones de descuento para tu negocio',
    template: '%s · Ecocupon',
  },
  description: 'Crea cupones con descuento, código y QR, compártelos por WhatsApp y mide cuánta gente los vio.',
  generator: 'Ecocupon',
  // Sin `url` acá: si vive en el layout, todas las páginas heredan la portada
  // como su propia URL. Cada página lo declara vía `pageMetadata`.
  openGraph: {
    type: 'website',
    locale: 'es_CL',
    siteName: 'Ecocupon',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [DEFAULT_OG_IMAGE.url],
  },
  icons: {
    icon: [
      { url: '/favicon.ico?v=brand2', sizes: 'any' },
      { url: '/icon.svg?v=brand2', type: 'image/svg+xml' },
      { url: '/icon-light-32x32.png?v=brand2', type: 'image/png', sizes: '32x32' },
    ],
    apple: '/apple-icon.png?v=brand2',
  },
  manifest: '/manifest.webmanifest',
  themeColor: '#16a34a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es-CL" className={`bg-background ${geist.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased min-h-screen">
        <JsonLd data={organizationJsonLd()} />
        <JsonLd data={websiteJsonLd()} />
        <OfflineBanner />
        <PwaInit />
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

