import type { Metadata } from 'next'
import { connection } from 'next/server'
import './globals.css'

export const metadata: Metadata = { title: { default: 'Finanzas Pro', template: '%s | Finanzas Pro' }, robots: { index: false, follow: false } }

export default async function Raiz({ children }: { children: React.ReactNode }) {
  // La política de contenido lleva una clave por petición: ninguna página puede quedar generada de antemano.
  await connection()
  return <html lang="es-DO"><body>{children}</body></html>
}
