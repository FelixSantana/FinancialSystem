import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = { title: { default: 'Finanzas Pro', template: '%s | Finanzas Pro' }, robots: { index: false, follow: false } }

export default function Raiz({ children }: { children: React.ReactNode }) {
  return <html lang="es-DO"><body>{children}</body></html>
}
