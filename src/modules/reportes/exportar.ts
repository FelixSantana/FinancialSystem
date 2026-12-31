import { strToU8, zipSync } from 'fflate'
import PDFDocument from 'pdfkit'
import { formatoDinero } from '../../lib/dinero.ts'
import { formatoFecha } from '../../lib/fechas.ts'
import type { Columna, Fila, Informe, Tipo } from './tipos.ts'

export const FORMATOS = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf' } as const
export type Formato = keyof typeof FORMATOS

export const mostrar = (v: string | number | boolean | null | undefined, tipo: Tipo, moneda: string) =>
  v === null || v === undefined || v === '' ? '' : tipo === 'dinero' ? (moneda ? formatoDinero(String(v), moneda) : formatoDinero(String(v), '').replace(/^(-?) /, '$1')) : tipo === 'fecha' ? formatoFecha(String(v)) : tipo === 'porcentaje' ? `${v}%` : String(v)
const filasDe = (i: Informe) => (i.total ? [...i.filas, i.total] : i.filas)

/** Un texto que empieza como fórmula se ejecutaría al abrir el archivo: se antepone un apóstrofo. */
const celdaCsv = (v: Fila[string] | undefined, { tipo }: Columna) => {
  let t = v === null || v === undefined ? '' : tipo === 'fecha' ? formatoFecha(String(v)) : String(v)
  if (tipo === 'texto' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}
/** Solo encabezados y datos, para que cualquier programa lo lea. La marca inicial hace que Excel respete los acentos. */
export const aCsv = (i: Informe) => '\ufeff' + [i.columnas.map((c) => celdaCsv(c.titulo, { ...c, tipo: 'texto' })), ...i.filas.map((f) => i.columnas.map((c) => celdaCsv(f[c.clave], c)))].map((l) => l.join(',')).join('\r\n') + '\r\n'

const xml = (t: string) => t.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const letra = (n: number): string => (n < 26 ? '' : letra(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26))
const serie = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5)
// Índices de `cellXfs` en styles.xml; +5 es la misma celda en negrita.
const ESTILO: Record<Tipo, number> = { texto: 0, dinero: 1, porcentaje: 2, fecha: 3, entero: 4 }

/** Libro de Excel de una hoja: importes y fechas son valores, no textos, para poder sumar y ordenar. */
export function aXlsx(i: Informe) {
  let n = 0
  const filas: string[] = [], fila = (celdas: string) => { filas.push(`<row r="${++n}">${celdas}</row>`) }
  const texto = (c: number, t: string, s: number) => `<c r="${letra(c)}${n + 1}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c>`
  const celda = (c: number, v: Fila[string] | undefined, tipo: Tipo, negrita: boolean) => {
    const s = ESTILO[tipo] + (negrita ? 5 : 0)
    if (v === null || v === undefined || v === '') return `<c r="${letra(c)}${n + 1}" s="${s}"/>`
    return tipo === 'texto' ? texto(c, String(v), s) : `<c r="${letra(c)}${n + 1}" s="${s}"><v>${tipo === 'fecha' ? serie(String(v)) : tipo === 'porcentaje' ? (Number(v) / 100).toFixed(4) : String(v)}</v></c>`
  }
  fila(texto(0, `Finanzas Pro: ${i.titulo}`, 10)); fila(texto(0, `${i.alcance}${i.moneda && `. Importes en ${i.moneda}`}`, 0))
  for (const t of i.notas) fila(texto(0, t, 0))
  fila('')
  fila(i.columnas.map((c, k) => texto(k, c.titulo, c.tipo === 'texto' || c.tipo === 'fecha' ? 11 : 12)).join(''))
  const encabezado = n
  for (const f of i.filas) fila(i.columnas.map((c, k) => celda(k, f[c.clave], c.tipo, !!f._fuerte)).join(''))
  const fin = n
  if (i.total) fila(i.columnas.map((c, k) => celda(k, i.total![c.clave], c.tipo, true)).join(''))
  const ancho = (c: Columna) => Math.min(48, Math.max(12, c.titulo.length + 2, ...i.filas.slice(0, 500).map((f) => mostrar(f[c.clave], c.tipo, i.moneda).length + 2)))
  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="${encabezado}" topLeftCell="A${encabezado + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${i.columnas.map((c, k) => `<col min="${k + 1}" max="${k + 1}" width="${ancho(c)}" customWidth="1"/>`).join('')}</cols><sheetData>${filas.join('')}</sheetData>${i.filas.length ? `<autoFilter ref="A${encabezado}:${letra(i.columnas.length - 1)}${fin}"/>` : ''}<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`
  const formatos = [0, 164, 165, 166, 3], xf = (num: number, fuente: number, relleno = 0) => `<xf numFmtId="${num}" fontId="${fuente}" fillId="${relleno}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>`
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF142B52"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF142B52"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="13">${formatos.map((f) => xf(f, 0)).join('')}${formatos.map((f) => xf(f, 1)).join('')}${xf(0, 2)}${xf(0, 3, 2)}${xf(0, 3, 2).replace('/>', ' applyAlignment="1"><alignment horizontal="right"/></xf>')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  const nombre = i.titulo.slice(0, 31), rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', filtro = i.filas.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(nombre)}'!$A$${encabezado}:$${letra(i.columnas.length - 1)}$${fin}</definedName></definedNames>` : ''
  return zipSync({
    '[Content_Types].xml': strToU8(`${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${cab}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="${xml(nombre)}" sheetId="1" r:id="rId1"/></sheets>${filtro}</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(hoja), 'xl/styles.xml': strToU8(estilos),
  }, { level: 6 })
}

// La letra incluida en el PDF cubre el español; lo que no (un emoji, por ejemplo) se omite.
const imprimible = (t: string) => t.normalize('NFC').replace(/[^\u0020-\u007e\u00a0-\u00ff€–—‘’“”•…]/gu, '')

export function aPdf(i: Informe, generado: string): Promise<Uint8Array> {
  const ancha = i.columnas.length > 5, doc = new PDFDocument({ size: 'LETTER', layout: ancha ? 'landscape' : 'portrait', margins: { top: 48, left: 40, right: 40, bottom: 48 }, bufferPages: true, info: { Title: `${i.titulo} - Finanzas Pro`, Creator: 'Finanzas Pro' } })
  const partes: Uint8Array[] = [], listo = new Promise<Uint8Array>((ok, mal) => { doc.on('data', (d: Uint8Array) => partes.push(d)); doc.on('end', () => ok(Buffer.concat(partes))); doc.on('error', mal) })
  const x0 = 40, util = doc.page.width - 80, abajo = doc.page.height - 56, tam = i.columnas.length > 8 ? 7 : 8.5, der = (c: Columna) => c.tipo !== 'texto' && c.tipo !== 'fecha'
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#142b52').text(imprimible(i.titulo), x0, 48)
  doc.font('Helvetica').fontSize(10).fillColor('#56617a').text(imprimible(`${i.alcance}${i.moneda && `. Importes en ${i.moneda}`}`)).moveDown(0.8)
  if (i.resumen.length) {
    const y = doc.y, w = util / i.resumen.length
    i.resumen.forEach((r, k) => { doc.font('Helvetica').fontSize(8.5).fillColor('#56617a').text(imprimible(r.t), x0 + k * w, y, { width: w - 8 }); doc.font('Helvetica-Bold').fontSize(i.resumen.length > 4 ? 10 : 12).fillColor('#17223b').text(imprimible(mostrar(r.v, r.tipo, i.moneda)), x0 + k * w, y + 13, { width: w - 8, height: 16, ellipsis: true }) })
    doc.y = y + 38
  }
  for (const n of i.notas) doc.font('Helvetica').fontSize(9).fillColor('#56617a').text(imprimible(n), x0, doc.y, { width: util })
  if (i.notas.length) doc.moveDown(0.6)

  // Cada columna pide lo que ocupa su texto más largo, con un tope; si no cabe, se reparte.
  const medir = (c: Columna) => { doc.font('Helvetica-Bold').fontSize(tam); const w = (t: string) => doc.widthOfString(imprimible(t)); return Math.min(170, Math.max(...c.titulo.split(' ').map(w), ...filasDe(i).slice(0, 400).map((f) => w(mostrar(f[c.clave], c.tipo, i.moneda)))) + 12) }
  const pide = i.columnas.map(medir), suma = pide.reduce((a, b) => a + b, 0), fijo = pide.reduce((s, w, k) => s + (i.columnas[k]!.tipo === 'texto' ? 0 : w), 0)
  const anchos = suma <= util ? pide.map((w) => (w * util) / suma) : pide.map((w, k) => (i.columnas[k]!.tipo === 'texto' && util > fijo ? (w * (util - fijo)) / (suma - fijo) : util > fijo ? w : (w * util) / suma))
  const pintar = (textos: string[], fuente: string, color: string, fondo?: string) => {
    doc.font(fuente).fontSize(tam)
    const alto = Math.max(...textos.map((t, k) => doc.heightOfString(t || ' ', { width: anchos[k]! - 8 }))) + 8, y = doc.y
    if (fondo) doc.rect(x0, y, util, alto).fill(fondo)
    let x = x0
    textos.forEach((t, k) => { doc.fillColor(color).text(t, x + 4, y + 4, { width: anchos[k]! - 8, align: der(i.columnas[k]!) ? 'right' : 'left' }); x += anchos[k]! })
    doc.y = y + alto
    if (!fondo) doc.moveTo(x0, doc.y).lineTo(x0 + util, doc.y).lineWidth(0.5).strokeColor('#dfe4ee').stroke()
  }
  const encabezado = () => pintar(i.columnas.map((c) => imprimible(c.titulo)), 'Helvetica-Bold', '#ffffff', '#142b52')
  encabezado()
  for (const f of filasDe(i)) {
    const textos = i.columnas.map((c) => imprimible(mostrar(f[c.clave], c.tipo, i.moneda))), fuerte = f === i.total || f._fuerte
    doc.font(fuerte ? 'Helvetica-Bold' : 'Helvetica').fontSize(tam)
    if (doc.y + Math.max(...textos.map((t, k) => doc.heightOfString(t || ' ', { width: anchos[k]! - 8 }))) + 8 > abajo) { doc.addPage(); doc.y = 48; encabezado() }
    pintar(textos, fuerte ? 'Helvetica-Bold' : 'Helvetica', '#17223b')
  }
  if (!i.filas.length) doc.moveDown().font('Helvetica').fontSize(10).fillColor('#56617a').text('No hay datos en este período.', x0)
  const { count } = doc.bufferedPageRange()
  for (let p = 0; p < count; p++) {
    doc.switchToPage(p); doc.page.margins.bottom = 0
    doc.font('Helvetica').fontSize(8).fillColor('#56617a').text(`Finanzas Pro, generado el ${formatoFecha(generado)}`, x0, doc.page.height - 32, { lineBreak: false }).text(`Página ${p + 1} de ${count}`, x0, doc.page.height - 32, { width: util, align: 'right', lineBreak: false })
  }
  doc.end()
  return listo
}
