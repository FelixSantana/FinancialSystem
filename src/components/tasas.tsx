'use client'
import { Trash2 } from 'lucide-react'
import { formatoFecha } from '@/lib/fechas'
import { accionEliminarTasa, accionGuardarTasa } from '@/modules/tasas/acciones'
import { BotonAccion, Campo, ErrorGeneral, useEnvio } from './formulario'

const MONEDAS = { DOP: 'Peso dominicano', USD: 'Dólar estadounidense', EUR: 'Euro' }
export function Tasas({ base, tasas, hoy }: { base: string; tasas: { id: string; de: string; a: string; tasa: string; fecha: string }[]; hoy: string }) {
  const { enviar, enviando, estado } = useEnvio(accionGuardarTasa, (_, f) => f.reset())
  return <section className="panel p-6"><h2 className="text-lg font-bold">Tasas de cambio</h2><p className="mb-4 mt-1 text-tenue">Sirven para sumar tus monedas en el patrimonio neto. No cambian ningún saldo.</p>
    <form onSubmit={enviar} noValidate className="grid gap-4 sm:grid-cols-2">
      <Campo nombre="fromCurrency" etiqueta="Moneda" estado={estado}>{(p) => <select {...p}>{Object.entries(MONEDAS).filter(([k]) => k !== base).map(([k, t]) => <option key={k} value={k}>{t} ({k})</option>)}</select>}</Campo>
      <Campo nombre="rate" etiqueta={`Cuántos ${base} vale una unidad`} estado={estado}>{(p) => <input {...p} inputMode="decimal" autoComplete="off" />}</Campo>
      <Campo nombre="validOn" etiqueta="Fecha" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
      <button className="boton h-11 self-end" disabled={enviando}>Guardar tasa</button><ErrorGeneral estado={estado} /></form>
    {tasas.length > 0 && <ul className="mt-4 max-h-72 divide-y divide-borde overflow-y-auto">{tasas.map((t) => <li key={t.id} className="flex items-center gap-3"><span className="min-w-0 flex-1 tabular-nums">1 {t.de} = {t.tasa} {t.a}<span className="block text-sm text-tenue">{formatoFecha(t.fecha)}</span></span><BotonAccion etiqueta={`Eliminar la tasa de ${t.de} del ${formatoFecha(t.fecha)}`} className="grid size-11 place-items-center rounded-lg text-tenue hover:bg-suave" accion={accionEliminarTasa.bind(null, t.id)} pregunta="¿Eliminar esta tasa?" confirmar="Eliminar"><Trash2 size={17} aria-hidden /></BotonAccion></li>)}</ul>}
  </section>
}
