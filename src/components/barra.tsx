/** Barra de avance. El valor va siempre escrito al lado: el color solo refuerza. */
export function Barra({ valor, etiqueta, tono = 'azul' }: { valor: string; etiqueta: string; tono?: 'azul' | 'ingreso' | 'limite' }) {
  const n = Number(valor), ancho = Math.min(Math.max(n, 0), 100)
  const color = tono === 'limite' ? (n >= 100 ? 'bg-gasto' : n >= 75 ? 'bg-[#f2a600]' : 'bg-azul') : tono === 'ingreso' ? 'bg-ingreso' : 'bg-azul'
  return <div role="meter" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ancho} aria-valuetext={`${valor}%`} className="h-2.5 overflow-hidden rounded-full bg-suave"><div className={`h-full rounded-full ${color}`} style={{ width: `${ancho}%` }} /></div>
}
export const Dato = ({ t, children, fuerte }: { t: string; children: React.ReactNode; fuerte?: boolean }) => <div><dt className="text-sm text-tenue">{t}</dt><dd className={`tabular-nums ${fuerte ? 'text-xl font-bold' : 'font-semibold'}`}>{children}</dd></div>
