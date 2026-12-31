import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { hoyEn } from '../../src/lib/fechas.ts'
import { guardarAdjunto } from '../../src/modules/adjuntos/servicio.ts'
import { refrescarAvisos } from '../../src/modules/avisos/servicio.ts'
import { cargarDemo } from '../../src/modules/demo/servicio.ts'
import { sincronizar } from '../../src/modules/programaciones/servicio.ts'
import { exportarDatos, restaurarDatos } from '../../src/modules/respaldo/servicio.ts'
import { resumenFinanciero } from '../../src/modules/resumen/servicio.ts'
import { actividad, eliminarCuenta, registrarSuceso, intentosAgotados } from '../../src/modules/seguridad/servicio.ts'
import { abrir, falla } from '../apoyo.ts'

const { como, cuenta, usuario, sinDeriva, dueno, pool, cerrar } = abrir(), HOY = hoyEn()
let ana: string, copia: string
const exportar = (u = ana) => como(u, exportarDatos), restaurar = (t: string, u = ana) => como(u, (tx) => restaurarDatos(tx, t))
const igual = (t: string) => { const { creado, ...r } = JSON.parse(t); return r }
/** Cambia la copia sin pasar los importes por números. */
const alterada = async (cambio: string) => (await dueno.query(`with p as (select $1::jsonb as j) select (${cambio})::text as t from p`, [copia])).rows[0].t as string
beforeAll(async () => {
  ana = await usuario(); await como(ana, (tx) => cargarDemo(tx, ana, HOY)); await como(ana, (tx) => sincronizar(tx, ana, HOY)); await cuenta(ana, '9999999999999999.99', { name: 'Enorme' })
  await como(ana, async (tx) => { const [m] = (await tx.execute<{ id: string }>(sql`select id from transactions where kind = 'expense' and deleted_at is null and status = 'completed' order by id limit 1`)).rows; await guardarAdjunto(tx, ana, m!.id, 'recibo.pdf', Buffer.from('%PDF-1.4 prueba')) })
  copia = await exportar()
})
afterAll(cerrar)

describe('copia de seguridad', () => {
  test('restaurar devuelve exactamente lo guardado, al centavo, con comprobantes y avisos', async () => {
    const antes = await como(ana, (tx) => resumenFinanciero(tx, HOY))
    await como(ana, async (tx) => { await tx.execute(sql`select delete_demo_data()`) }); await cuenta(ana, '5', { name: 'Después de la copia' })
    expect(igual(await exportar())).not.toEqual(igual(copia)); expect(await restaurar(copia)).toBeGreaterThan(250)
    // Comparado como texto: ni un centavo de diferencia en 9,999,999,999,999,999.99. El comprobante se había borrado con la demostración.
    const sin = (t: string) => t.replace(/"creado": "[^"]+", /, '').replace(/"comprobantes": \[[^\]]*\]/, ''); expect(sin(await exportar())).toBe(sin(copia)); expect(copia).toContain('9999999999999999.99')
    expect(await como(ana, (tx) => resumenFinanciero(tx, HOY))).toEqual(antes); expect(await sinDeriva()).toEqual([])
    await como(ana, (tx) => sincronizar(tx, ana, HOY)); await como(ana, refrescarAvisos); expect(sin(await exportar())).toBe(sin(copia))
  })
  test('restaurar encima conserva los comprobantes que ya estaban y los triggers siguen vigilando', async () => {
    const u = await usuario(), c = await cuenta(u, '100'); await como(u, async (tx) => { const [m] = (await tx.execute<{ id: string }>(sql`select id from transactions limit 1`)).rows; await guardarAdjunto(tx, u, m!.id, 'a.pdf', Buffer.from('%PDF-1')) })
    const t = await exportar(u); await restaurar(t, u); expect(igual(await exportar(u))).toEqual(igual(t)); expect(igual(t).comprobantes).toHaveLength(1)
    expect((await dueno.query(`select count(*)::int as n from pg_trigger where not tgisinternal and tgenabled = 'D'`)).rows[0].n).toBe(0)
    expect(await falla(como(u, (tx) => tx.execute(sql`insert into transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, idempotency_key) values (${u}, ${c}, 'DOP', 'expense', -1, 101, 'completed', ${HOY}, 'x', gen_random_uuid())`)))).toBe('FP001')
  })
  test.each([
    ['no es JSON', 'x', 'FP015'], ['otro programa', '{"formato":"otro"}', 'FP015'],
    ['falta una tabla', `j #- '{datos,transfers}'`, 'FP015'], ['saldo negativo', `jsonb_set(j, '{datos,transactions}', (select jsonb_agg(case when x->>'kind' = 'opening' then x || '{"amount": 0.01}' else x end) from jsonb_array_elements(j->'datos'->'transactions') x))`, 'FP016'],
    ['media transferencia', `jsonb_set(j, '{datos,transactions}', (select jsonb_agg(x) from jsonb_array_elements(j->'datos'->'transactions') x where x->>'kind' <> 'transfer_in'))`, 'FP016'],
    ['importe que no es un número', `jsonb_set(j, '{datos,transactions,0,amount}', '"NaN"')`, 'FP016'],
    ['importe negativo', `jsonb_set(j, '{datos,transactions,0,amount}', '-5')`, '23514'], ['movimiento sin cuenta', `jsonb_set(j, '{datos,accounts}', '[]')`, '23503'],
  ])('un archivo dañado (%s) no cambia nada', async (_, cambio, codigo) => {
    const antes = igual(await exportar()), t = cambio.startsWith('j') ? await alterada(cambio) : cambio
    expect(await falla(restaurar(t))).toBe(codigo); expect(igual(await exportar())).toEqual(antes); expect((await dueno.query(`select count(*)::int as n from pg_trigger where tgenabled = 'D'`)).rows[0].n).toBe(0)
  })
  test('el archivo no puede tocar a otro usuario', async () => {
    const beto = await usuario(); await cuenta(beto, '70'); const suyo = igual(await exportar(beto)), mio = igual(await exportar())
    expect(await falla(restaurar(copia, beto))).toBe('23505'); expect(igual(await exportar(beto))).toEqual(suyo)
    // Aunque el archivo diga que las filas son de otro, quedan a nombre de quien restaura.
    await restaurar((await alterada(`jsonb_set(j, '{datos,accounts,0,user_id}', to_jsonb('${beto}'::text))`))); expect(igual(await exportar(beto))).toEqual(suyo); expect(igual(await exportar())).toEqual(mio)
  })
  test('restaurar no bloquea a las demás personas', async () => {
    const beto = await usuario(); let soltar!: () => void; const espera = new Promise<void>((r) => { soltar = r })
    let lista!: () => void; const restaurada = new Promise<void>((r) => { lista = r })
    const larga = como(ana, async (tx) => { await restaurarDatos(tx, copia); lista(); await espera }); await restaurada
    try { await dueno.query(`set statement_timeout = '3s'`); expect(await Promise.race([cuenta(beto, '80').then(() => 'pudo'), new Promise((r) => setTimeout(() => r('bloqueada'), 3000))])).toBe('pudo') } finally { soltar(); await larga; await dueno.query('reset statement_timeout') }
    expect(await sinDeriva()).toEqual([])
  })
  test('la aplicación no puede apagar las reglas por su cuenta, y todo trigger de estas tablas tiene la condición', async () => {
    const u = await usuario(), c = await cuenta(u, '100')
    expect(await falla(como(u, async (tx) => { await tx.execute(sql`select set_config('app.restoring', 'on', true)`); await tx.execute(sql`insert into transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, idempotency_key) values (${u}, ${c}, 'DOP', 'expense', -1, 101, 'completed', ${HOY}, 'x', gen_random_uuid())`) }))).toBe('FP001')
    expect(await falla(como(u, (tx) => tx.execute(sql`insert into restore_runs values (pg_current_xact_id())`)))).toBe('42501')
    // Después de restaurar, en la misma transacción, las reglas vuelven.
    expect(await falla(como(u, async (tx) => { await restaurarDatos(tx, await exportarDatos(tx)); await tx.execute(sql`insert into transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, idempotency_key) values (${u}, ${c}, 'DOP', 'expense', -1, 101, 'completed', ${HOY}, 'x', gen_random_uuid())`) }))).toBe('FP001')
    expect((await dueno.query(`select tgrelid::regclass::text || '.' || tgname as t from pg_trigger where not tgisinternal and tgrelid::regclass::text = any(backup_tables()) and pg_get_triggerdef(oid) not like '%is_restoring()%'`)).rows).toEqual([])
  })
  test('cada persona tiene un cupo de comprobantes', async () => {
    const u = await usuario(); await cuenta(u, '100'); const [m] = (await como(u, (tx) => tx.execute<{ id: string }>(sql`select id from transactions limit 1`))).rows
    const pdf = Buffer.alloc(4 * 1024 * 1024); pdf.write('%PDF-')
    expect(await falla(como(u, async (tx) => { for (let i = 0; i < 13; i++) { const r = (await tx.execute<{ id: string }>(sql`insert into transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, idempotency_key) select user_id, account_id, currency, 'expense', -1, 1, 'pending', occurred_on, 'x', gen_random_uuid() from transactions where id = ${m!.id} returning id`)).rows[0]!; await guardarAdjunto(tx, u, r.id, 'g.pdf', pdf) } }))).toMatch(/50 MB/)
  })
  test('los saldos salen del libro, no del archivo', async () => { await restaurar(await alterada(`jsonb_set(j, '{datos,accounts,0,current_balance}', '777')`)); expect(await sinDeriva()).toEqual([]) })
})
describe('registro de seguridad', () => {
  test('guarda sucesos propios y limita los intentos', async () => {
    const u = await usuario(), beto = await usuario(); for (let i = 0; i < 4; i++) await como(u, (tx) => registrarSuceso(tx, 'restore_denied')); expect(await como(u, intentosAgotados)).toBe(false); await como(u, (tx) => registrarSuceso(tx, 'restore_denied'))
    expect(await como(u, intentosAgotados)).toBe(true); expect(await como(beto, intentosAgotados)).toBe(false); expect((await como(u, (tx) => actividad(tx, 'America/Santo_Domingo')))[0]!.texto).toMatch(/contraseña incorrecta/)
    expect(await falla(como(u, (tx) => tx.execute(sql`select log_security_event('otra')`)))).toBe('22023'); expect(await falla(como(u, (tx) => tx.execute(sql`insert into audit_logs (user_id, table_name, record_id, action) values (${u}, 'x', 'x', 'x')`)))).toBe('42501')
  })
})
describe('eliminar la cuenta', () => {
  test('no deja nada de quien la elimina, ni toca a los demás', async () => {
    const u = await usuario(), beto = await usuario(); await como(u, (tx) => cargarDemo(tx, u, HOY)); await como(u, (tx) => sincronizar(tx, u, HOY)); await cuenta(u, '500'); await cuenta(beto, '70')
    await como(u, async (tx) => { const [m] = (await tx.execute<{ id: string }>(sql`select id from transactions where deleted_at is null limit 1`)).rows; await guardarAdjunto(tx, u, m!.id, 'a.pdf', Buffer.from('%PDF-1')); await refrescarAvisos(tx); await registrarSuceso(tx, 'delete_denied') })
    await dueno.query(`insert into auth.account (id, account_id, provider_id, user_id, password) values ($1, $1, 'credential', $1, 'x')`, [u])
    const suyo = igual(await exportar(beto)); await como(u, eliminarCuenta)
    // Toda tabla con dueño, también las que se añadan después.
    const { rows } = await dueno.query(`select table_schema || '.' || quote_ident(table_name) as t, column_name as c from information_schema.columns join pg_tables on schemaname = table_schema and tablename = table_name where table_schema in ('public', 'auth') and column_name = 'user_id'`); expect(rows.length).toBeGreaterThan(18)
    for (const { t, c } of [...rows, { t: 'users', c: 'id' }, { t: 'auth."user"', c: 'id' }]) expect([t, (await dueno.query(`select count(*)::int as n from ${t} where ${c} = $1`, [u])).rows[0].n]).toEqual([t, 0])
    expect(igual(await exportar(beto))).toEqual(suyo); expect(await sinDeriva()).toEqual([]); expect(await falla(como(u, eliminarCuenta))).toBe('42501')
  })
  test('sin identificarse no borra nada', async () => { const antes = (await dueno.query('select count(*)::int as n from users')).rows[0].n; expect(await falla(pool.query('select delete_account()'))).toBe('42501'); expect((await dueno.query('select count(*)::int as n from users')).rows[0].n).toBe(antes) })
})
