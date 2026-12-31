import { leerFiltros } from '@/modules/movimientos/esquema'
import { leerProyeccion } from '@/modules/proyeccion/calculo'
import { aCsv, aPdf, aXlsx, FORMATOS, type Formato } from '@/modules/reportes/exportar'
import { generarInforme, informeMovimientos, informeProyeccion } from '@/modules/reportes/servicio'
import { leerConsulta } from '@/modules/reportes/tipos'
import { sesion } from '@/server/auth'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'
import { mensajeDeError } from '@/server/errores'

/** Descarga un reporte, la proyección o la lista de movimientos, con los mismos parámetros que su pantalla. */
export async function GET(req: Request) {
  if (!(await sesion())) return new Response('No encontrado', { status: 404 })
  const sp = Object.fromEntries(new URL(req.url).searchParams), f = sp.formato ?? '', tipo = sp.tipo ?? 'informe'
  if (!Object.hasOwn(FORMATOS, f) || !['informe', 'proyeccion', 'movimientos'].includes(tipo)) return new Response('Formato no válido', { status: 400 })
  try {
    const { usuario, catalogo, perfil, hoy } = await contexto(), monedas = [...new Set(catalogo.cuentas.map((c) => c.currency))], base = perfil.baseCurrency
    const i = await conUsuario(usuario.id, (tx) => tipo === 'movimientos' ? informeMovimientos(tx, leerFiltros(sp)) : tipo === 'proyeccion' ? informeProyeccion(tx, leerProyeccion(sp, monedas, base), hoy) : generarInforme(tx, leerConsulta(sp, hoy, monedas, base), hoy, base))
    const cuerpo = f === 'csv' ? aCsv(i) : f === 'xlsx' ? aXlsx(i) : await aPdf(i, hoy), nombre = [i.titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), i.moneda.toLowerCase(), hoy].filter(Boolean).join('-')
    return new Response(cuerpo as BodyInit, { headers: { 'Content-Type': FORMATOS[f as Formato], 'Content-Disposition': `attachment; filename="${nombre}.${f}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } })
  } catch (e) { return new Response(mensajeDeError(e), { status: 500 }) }
}
