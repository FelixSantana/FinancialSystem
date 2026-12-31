'use client'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { accionAgregar, accionArchivar, accionRenombrar } from '@/modules/catalogos/acciones'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { accionCargarDemo, accionEliminarDemo, accionPerfil } from '@/modules/perfil/acciones'
import { NOMBRES_ZONA, ZONAS, type Zona } from '@/modules/perfil/zonas'
import { CasillasAviso } from './casillas-aviso'
import { BotonAccion, Campo, ErrorGeneral, useEnvio } from './formulario'

export function Preferencias({ nombre, tema, avisos, moneda, zona }: { nombre: string; tema: string; avisos: number[]; moneda: string; zona: Zona }) {
  const { enviar, enviando, estado } = useEnvio(accionPerfil)
  return <form onSubmit={enviar} noValidate className="panel grid gap-4 p-6"><h2 className="text-lg font-bold">Preferencias</h2>
    <Campo nombre="displayName" etiqueta="Tu nombre" estado={estado}>{(p) => <input {...p} maxLength={80} defaultValue={nombre} autoComplete="name" />}</Campo>
    <Campo nombre="theme" etiqueta="Tema" estado={estado}>{(p) => <select {...p} defaultValue={tema}><option value="light">Claro</option><option value="dark">Oscuro</option><option value="system">Según el dispositivo</option></select>}</Campo>
    <Campo nombre="baseCurrency" etiqueta="Moneda principal" ayuda="La que aparece primero en Inicio y Reportes. No convierte tus cuentas." estado={estado}>{(p) => <select {...p} defaultValue={moneda}><option value="DOP">Peso dominicano (RD$)</option><option value="USD">Dólar estadounidense (US$)</option><option value="EUR">Euro (€)</option></select>}</Campo>
    <Campo nombre="timeZone" etiqueta="Zona horaria" ayuda="Decide qué día es hoy para tus movimientos y avisos." estado={estado}>{(p) => <select {...p} defaultValue={zona}>{ZONAS.map((z) => <option key={z} value={z}>{NOMBRES_ZONA[z]}</option>)}</select>}</Campo>
    <CasillasAviso leyenda="Avisarme de pagos y cobros" elegidos={avisos} />
    <ErrorGeneral estado={estado} /><button className="boton justify-self-start" disabled={enviando}>Guardar</button></form>
}

export function Demostracion({ cargada }: { cargada: boolean }) {
  return <section className="panel p-6"><h2 className="text-lg font-bold">Datos de demostración</h2><p className="mb-4 mt-1 text-tenue">{cargada ? 'Hay tres cuentas de ejemplo con seis meses de movimientos ficticios, programaciones, una tarjeta, un préstamo, presupuestos y metas.' : 'Carga tres cuentas de ejemplo con seis meses de movimientos ficticios y programaciones para probar el sistema.'}</p>
    {cargada ? <BotonAccion className="boton-2 text-gasto-texto" accion={accionEliminarDemo} pregunta="¿Eliminar los datos de demostración?" detalle="Se borran las cuentas de ejemplo y todo lo registrado en ellas, también lo que hayas agregado tú. Tus cuentas reales no cambian." confirmar="Eliminar"><Trash2 size={18} aria-hidden />Eliminar datos de demostración</BotonAccion> : <CargarDemo />}</section>
}
export const CargarDemo = () => <BotonAccion accion={accionCargarDemo}>Cargar datos de demostración</BotonAccion>

type Tipo = 'categoria' | 'subcategoria' | 'metodo'
function Agregar({ tipo, extra, etiqueta }: { tipo: Tipo; extra?: Record<string, string>; etiqueta: string }) {
  const { enviar, enviando, estado } = useEnvio(accionAgregar, (_, f) => f.reset()), error = estado.campos?.name?.[0] ?? estado.error
  return <form onSubmit={enviar} noValidate className="py-2"><input type="hidden" name="tipo" value={tipo} />{Object.entries(extra ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<div className="flex gap-2"><input name="name" aria-label={etiqueta} placeholder={etiqueta} maxLength={60} className="campo mt-0" /><button className="boton-2 px-3" aria-label={`Agregar: ${etiqueta}`} disabled={enviando}><Plus size={20} aria-hidden /></button></div><p role="alert" className="mt-1 text-sm text-gasto-texto empty:hidden">{error}</p></form>
}
function Elemento({ tipo, id, name, children }: { tipo: Tipo; id: string; name: string; children?: React.ReactNode }) {
  const [editando, setEditando] = useState(false), { enviar, enviando, estado } = useEnvio(accionRenombrar, () => setEditando(false))
  const boton = 'grid size-11 shrink-0 place-items-center rounded-lg text-tenue hover:bg-suave'
  return <li className="border-t border-borde first:border-0">{editando ? <form onSubmit={enviar} noValidate className="py-2"><input type="hidden" name="tipo" value={tipo} /><input type="hidden" name="id" value={id} /><div className="flex gap-2"><input name="name" aria-label="Nombre nuevo" defaultValue={name} maxLength={60} autoFocus className="campo mt-0" /><button className="boton px-4" disabled={enviando}>Guardar</button></div><p role="alert" className="mt-1 text-sm text-gasto-texto empty:hidden">{estado.campos?.name?.[0] ?? estado.error}</p></form>
    : <div className="flex items-center"><span className="min-w-0 flex-1 break-words">{name}</span><button type="button" aria-label={`Cambiar nombre de ${name}`} onClick={() => setEditando(true)} className={boton}><Pencil size={17} aria-hidden /></button><BotonAccion etiqueta={`Eliminar ${name}`} className={boton} accion={() => accionArchivar(tipo, id)} pregunta={`¿Eliminar ${name}?`} detalle="Dejará de aparecer al registrar. Los movimientos anteriores la conservan, y si la vuelves a crear se recupera." confirmar="Eliminar"><Trash2 size={17} aria-hidden /></BotonAccion></div>}{children}</li>
}

export function Catalogos({ catalogo }: { catalogo: Catalogo }) {
  const grupo = (kind: 'expense' | 'income', titulo: string) => <section className="panel p-6"><h2 className="text-lg font-bold">{titulo}</h2><Agregar tipo="categoria" extra={{ kind }} etiqueta="Categoría nueva" /><ul>{catalogo.categorias.filter((c) => c.kind === kind && !c.archivada).map((c) => { const subs = catalogo.subcategorias.filter((s) => s.categoryId === c.id && !s.archivada); return <Elemento key={c.id} tipo="categoria" id={c.id} name={c.name}><details className="pb-1 pl-3"><summary className="flex min-h-9 w-fit cursor-pointer items-center text-sm text-tenue">Subcategorías ({subs.length})</summary><Agregar tipo="subcategoria" extra={{ categoryId: c.id }} etiqueta={`Subcategoría de ${c.name}`} /><ul>{subs.map((s) => <Elemento key={s.id} tipo="subcategoria" id={s.id} name={s.name} />)}</ul></details></Elemento> })}</ul></section>
  return <div className="grid items-start gap-6 md:grid-cols-2">{grupo('expense', 'Categorías de gastos')}<div className="grid gap-6">{grupo('income', 'Categorías de ingresos')}<section className="panel p-6"><h2 className="text-lg font-bold">Métodos de pago</h2><Agregar tipo="metodo" etiqueta="Método nuevo" /><ul>{catalogo.metodos.filter((m) => !m.archivada).map((m) => <Elemento key={m.id} tipo="metodo" id={m.id} name={m.name} />)}</ul></section></div></div>
}
