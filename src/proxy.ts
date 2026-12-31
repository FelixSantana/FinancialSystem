import { NextResponse, type NextRequest } from 'next/server'

// Política de contenido estricta: solo se ejecutan scripts con la clave de esta petición, así que un texto malicioso guardado en la
// base no puede correr aunque llegara a la página. Los estilos admiten atributos `style`, que usan los gráficos y las barras.
export function proxy(peticion: NextRequest) {
  const clave = btoa(crypto.randomUUID()), dev = process.env.NODE_ENV === 'development'
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${clave}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", `connect-src 'self'${dev ? ' ws:' : ''}`,
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-src 'none'", "frame-ancestors 'none'", "worker-src 'self'", "manifest-src 'self'",
  ].join('; ')
  const cabeceras = new Headers(peticion.headers)
  cabeceras.set('x-nonce', clave); cabeceras.set('Content-Security-Policy', csp)
  const r = NextResponse.next({ request: { headers: cabeceras } })
  r.headers.set('Content-Security-Policy', csp)
  return r
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
