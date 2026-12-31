# Finanzas Pro: arquitectura

Describe lo que ya está construido y el rumbo de lo que falta; el estado de cada fase está en la sección 5.

## 1. Arquitectura tecnológica

| Capa | Elección | Motivo |
|---|---|---|
| Interfaz y servidor | Next.js 16 (App Router), React 19, TypeScript estricto | Páginas y Server Actions en un solo proyecto desplegable en Vercel |
| Estilos | Tailwind CSS 4, Inter, Lucide | La paleta pedida vive como variables en `src/app/globals.css` |
| Gráficos | Recharts | Según el alcance |
| Base de datos | PostgreSQL 16 | `NUMERIC`, transacciones, RLS y triggers |
| Acceso a datos | Drizzle ORM y migraciones SQL | Consultas tipadas sin esconder el SQL, necesario para RLS y triggers |
| Autenticación | Better Auth, sesiones en PostgreSQL | Ver decisión 1 |
| Validación | Zod en el servidor, más restricciones en la base | Dos barreras independientes |
| Pruebas | Vitest contra PostgreSQL real | Las reglas viven en la base: simularla no probaría nada |

### Decisiones

1. **Better Auth en lugar de Supabase Auth.** El alcance admite una solución equivalente. Funciona igual en Neon o en un PostgreSQL local, y permite probar sesiones y aislamiento sin un servicio externo. El correo para recuperar la contraseña sale por Resend. No sirve tal cual en Supabase: nuestras credenciales viven en un esquema `auth`, el mismo nombre que usa el suyo.
2. **Un solo libro de movimientos.** Efectivo, bancos, tarjetas y préstamos son cuentas; las dos últimas son pasivos con saldo negativo mientras se deba. Todo cambio de dinero es una fila de `transactions`. Así el pago de una tarjeta es una transferencia y no puede contarse como gasto por segunda vez.
3. **El saldo guardado solo lo cambia un trigger**, en la misma transacción que el movimiento. El rol de la aplicación no tiene permiso para escribir esa columna. La vista `account_balance_drift` compara saldo y libro, y debe estar siempre vacía.
4. **Tres roles de base de datos.** `finanzas_owner` migra; `finanzas_app` usa los datos financieros sujeto a RLS; `finanzas_auth` solo ve credenciales y sesiones.
5. **Claves foráneas compuestas `(user_id, id)`.** PostgreSQL no aplica RLS al comprobar claves foráneas. Con una clave simple se podría enlazar una cuenta ajena conociendo su identificador.
6. **Eliminar es anular.** Los movimientos se marcan con `deleted_at`, el saldo se revierte y `audit_logs` guarda el antes y el después. La aplicación no tiene permiso `DELETE` sobre el historial.
7. **Fechas financieras como `DATE`**, calculadas en `America/Santo_Domingo`. Los instantes técnicos son `TIMESTAMPTZ`.
8. **Los comprobantes se guardan en PostgreSQL** (`bytea`, hasta 4 MB y 5 por movimiento). Los protege la misma RLS que al movimiento y entran en la misma copia de seguridad, sin contratar otro servicio. El tipo se decide por el contenido del archivo. Si el volumen crece, conviene pasarlos a un almacén de objetos privado.
9. **Las comparaciones del dashboard son equivalentes.** Ingresos y gastos se comparan con los mismos días del mes anterior; los saldos, con su cierre. Sin dato anterior no se muestra porcentaje.
10. **Los datos de demostración viven en cuentas marcadas `is_demo`**, y un trigger marca todo lo que se registra en ellas. `delete_demo_data()` es la única operación que borra movimientos físicamente, y antes devuelve el saldo a las cuentas reales.
11. **`credit_card_transactions` es una vista**, no una tabla: duplicar los consumos permitiría que las dos copias se contradijeran.
12. **Las ocurrencias se guardan, no se calculan al vuelo.** Se genera un año por adelantado con clave única (programación, fecha). Se completan en la primera visita de cada día (`sincronizar`), sin tareas externas: si pasan semanas sin entrar, aparece todo lo atrasado, sin pagarlo. Cada ocurrencia copia los datos de su programación, así que editarla no reescribe lo anterior.
13. **La ocurrencia refleja a su movimiento.** Un trigger la mueve entre pendiente, ejecutada y cancelada, y la base rechaza una ejecutada sin movimiento confirmado. Siete días antes se crea el movimiento pendiente, salvo que la programación pida confirmación manual.
14. **`commitments` es la única lista de lo que falta por cobrar o pagar**: une pendientes, programados, estados de cuenta de tarjetas y cuotas de préstamos, sin repetirlos. De ahí salen el disponible, el calendario, el dashboard y los avisos.
15. **La proyección parte de `cash_events`**, no de `commitments`. Un gasto con tarjeta no mueve el dinero el día del consumo, sino al vencer su corte: la vista agrupa lo consumido y lo programado por estado de cuenta futuro y muestra solo ese pago. El cálculo por escenarios (`src/modules/proyeccion/calculo.ts`) es una función pura.
16. **Un reporte es un solo objeto `Informe`.** La pantalla, el Excel, el CSV y el PDF se generan de los mismos datos, así que no pueden contradecirse.
17. **El Excel se escribe a mano** sobre `fflate`: es una hoja con formatos, y evita una biblioteca grande. El PDF usa `pdfkit`, sin navegador en el servidor.
18. **La copia de seguridad la hace y la restaura la base.** `export_backup()` devuelve texto, y JavaScript nunca convierte un importe a número. `restore_backup()` reemplaza todo en una transacción, o no cambia nada: pone ella misma el dueño de cada fila, recalcula los saldos desde el libro y rechaza un archivo cuyas cuentas no cuadren (FP015, FP016). Los triggers callan solo en esa transacción (`is_restoring()`), así que los demás usuarios siguen trabajando, y la aplicación no puede activar esa señal por su cuenta. Los comprobantes se suben después, uno por uno, por el límite de 4.5 MB por petición de Vercel.
19. **Restaurar pide la contraseña** y se bloquea 15 minutos tras cinco fallos. No restaura avisos ni auditoría: los avisos se recalculan y el registro de auditoría no se puede reescribir.
20. **Política de contenido con una clave por petición** (`src/proxy.ts`): un script inyectado no se ejecuta. A cambio, ninguna página se genera de antemano. Los estilos en línea se permiten porque los gráficos los usan.
21. **La fecha siempre se muestra como DD/MM/YYYY**, el formato que pide el alcance. La moneda principal y la zona horaria sí se eligen en Configuración.
22. **El registro se abre con `OPEN_REGISTRATION=true`**. Sin proveedor de correo el registro es directo, por decisión del dueño: nadie comprueba que la dirección sea de quien la escribe ni se puede recuperar la contraseña. Al configurar el correo, la confirmación se activa sola. Con ella, registrar un correo que ya existe responde igual que uno nuevo y avisa solo a su dueño; restablecer la contraseña por correo confirma la dirección y anula la que hubiera puesto otra persona.
23. **Cada cuenta tiene hasta 50 MB de comprobantes**, porque todas comparten el espacio de la base.
24. **Eliminar la cuenta borra de verdad**, credenciales y auditoría incluidas (`delete_account()`). Pide la contraseña y no recibe a quién borrar: solo puede ser quien está identificado. Las copias del proveedor conservan lo borrado hasta que vence su plazo.

## 2. Módulos y dependencias

```mermaid
flowchart TD
  Acceso[Autenticación] --> Nucleo
  subgraph Nucleo[Núcleo financiero]
    Cuentas --> Libro[Libro de movimientos]
    Categorias[Categorías] --> Libro
    Libro --> Transferencias
  end
  Nucleo --> Programaciones
  Nucleo --> Tarjetas
  Nucleo --> Deudas
  Nucleo --> Presupuestos
  Nucleo --> Metas[Metas de ahorro]
  Programaciones --> Calendario
  Tarjetas --> Calendario
  Deudas --> Calendario
  Programaciones --> Proyeccion[Proyección]
  Tarjetas --> Proyeccion
  Deudas --> Proyeccion
  Programaciones --> Avisos[Notificaciones]
  Tarjetas --> Avisos
  Deudas --> Avisos
  Presupuestos --> Avisos
  Nucleo --> Reportes
  Proyeccion --> Inicio[Dashboard]
  Reportes --> Inicio
  Reportes --> Exportar[Excel, CSV, PDF]
```

Recorrido de una operación: formulario, Server Action, `exigirUsuario()`, validación con Zod, `conUsuario()` (abre la transacción y fija el usuario), servicio del módulo, restricciones y triggers, confirmación.

## 3. Modelo de datos

```mermaid
erDiagram
  users ||--o{ accounts : tiene
  users ||--o{ categories : define
  categories ||--o{ subcategories : agrupa
  accounts ||--o{ transactions : registra
  categories ||--o{ transactions : clasifica
  transfers ||--|{ transactions : "genera dos"
  accounts ||--o| credit_cards : "si es tarjeta"
  accounts ||--o| debts : "si es préstamo"
  debts ||--o{ debt_payments : recibe
  transfers ||--o| debt_payments : "capital"
  recurring_rules ||--o{ scheduled_occurrences : genera
  scheduled_occurrences ||--o| transactions : "se ejecuta como"
  transactions ||--o{ transaction_attachments : adjunta
  categories ||--o{ budgets : limita
  accounts ||--o{ savings_goals : guarda
  savings_goals ||--o{ savings_contributions : recibe
  transfers ||--o| savings_contributions : "si vino de otra cuenta"
  users ||--o{ notifications : recibe
  users ||--o{ audit_logs : deja
```

Columnas, claves, índices y restricciones están en [`src/db/schema.ts`](../src/db/schema.ts). Triggers, políticas y permisos, en [`drizzle/0001_reglas_financieras.sql`](../drizzle/0001_reglas_financieras.sql). También existen `currencies`, `exchange_rates` y `payment_methods`, y las tablas de credenciales en el esquema `auth`.

### Reglas que la base garantiza

| Regla | Mecanismo |
|---|---|
| Un pendiente no mueve el saldo | El trigger solo suma movimientos `completed` |
| Una transferencia tiene dos patas iguales | Trigger diferido al confirmar |
| No se duplica una ocurrencia | Único `(rule_id, due_on)`, y un solo movimiento vivo por ocurrencia |
| No se duplica una operación reenviada | Único `(user_id, idempotency_key)` |
| No hay saldo negativo sin permiso | `allow_negative` por cuenta |
| No se paga más de lo que se debe en un préstamo | Trigger de saldo |
| Un ajuste lleva motivo | Restricción `CHECK` |
| Nada se ejecuta con fecha futura | Trigger, con la zona horaria del usuario |

### Qué significa cada saldo

| Concepto | Cálculo |
|---|---|
| Contable | Suma de efectivo y bancos hoy |
| Apartado | Aportes a metas, también las cumplidas, hasta retirarlos o cancelar la meta |
| Comprometido | Gastos pendientes de esas cuentas, lo que falta por pagar del último estado de cuenta de cada tarjeta y las cuotas de préstamos, hasta la fecha de corte y con los atrasados |
| Disponible | Contable menos apartado menos comprometido |
| Proyectado | Contable más ingresos esperados menos comprometido. Es una estimación |

No se suman monedas distintas: cada una tiene su propio renglón. La deuda total se devuelve aparte como `owed`.

**Estado de cuenta de una tarjeta** (vista `card_statements`): lo facturado es la deuda al último día de corte; lo que falta por pagar es eso menos los pagos y reembolsos posteriores. Un consumo hecho después del corte sube el balance utilizado, pero no se compromete hasta el corte siguiente. Si el día 29, 30 o 31 no existe en el mes, se usa el último.

**Presupuestos:** uno por categoría, moneda y período. Cuentan los gastos realizados en cualquier cuenta, tarjetas incluidas, y muestran aparte lo pendiente. Pagar la tarjeta o el capital de un préstamo no los consume.

**Metas:** aportar desde la misma cuenta solo aparta el dinero; desde otra crea una transferencia. Ninguna cuenta puede tener apartado más de su saldo al aportar (FP013), ni una meta quedar en negativo (FP014).

**Cuotas de préstamos:** el interés de cada cuota se estima con la tasa sobre el balance pendiente y se corrige al registrar el pago; no reemplaza la tabla de amortización del banco. Un abono extraordinario no mueve la próxima cuota. Eliminar un pago revierte juntos capital, interés y fecha. El capital reduce la deuda y no es gasto; solo el interés lo es. En los reportes, las cuotas completas aparecen en el flujo de caja.

### Cómo se proyecta

| Escenario | Importes variables | Ingresos inciertos | Ingresos atrasados |
|---|---|---|---|
| Optimista | A favor, según el margen elegido | Incluidos, salvo que los excluyas | Cuentan hoy |
| Normal | Como están registrados | Incluidos, salvo que los excluyas | Cuentan hoy |
| Conservador | En contra, según el margen | Nunca | Nunca |

- El margen es 5, 10, 20 o 30 %. Solo cambia lo marcado como variable; no se aplica a pagos de tarjetas ni a cuotas.
- Los pagos atrasados se cuentan hoy en los tres escenarios.
- Falta dinero el día en que el saldo de cierre queda bajo cero, sumando las cuentas de esa moneda. Una cuenta concreta puede quedar corta antes; no se detecta.
- El gasto diario habitual es opcional y viene apagado. Es el promedio de los gastos variables sin programar de los últimos 90 días, tarjetas incluidas, y se descuenta por día desde mañana. Pide al menos 30 días de historia.
- No se estiman los intereses que cobraría una tarjeta si no se paga completa.
- El aviso automático usa 30 días, escenario normal y sin ingresos inciertos.

**Patrimonio neto en varias monedas:** se suma con la última tasa registrada en Configuración hasta la fecha del reporte. Si falta una, se dice cuál y no se da un total.

## 4. Estructura de carpetas

```
docs/                 Arquitectura, decisiones y despliegue
drizzle/              Migraciones SQL, en orden
scripts/              Creación de roles y migración
src/app/              Rutas: (acceso) públicas, (app) privadas, api/auth
src/components/       Componentes de interfaz
src/db/               Esquema y conUsuario(), la única puerta a los datos
src/lib/              Dinero y fechas, sin dependencias del servidor
src/modules/<módulo>/ esquema.ts (validación), servicio.ts (reglas), acciones.ts (Server Actions)
src/server/           Entorno, sesión, conexión y errores; nunca llega al navegador
tests/                unidad/ e integracion/ (PostgreSQL real)
```

Tablas y columnas en inglés, como en el alcance; interfaz, archivos y mensajes en español.

## 5. Plan de desarrollo

| Fase | Contenido | Se da por terminada cuando | Estado |
|---|---|---|---|
| 1. Arquitectura | Base de datos, seguridad, autenticación, reglas | Las reglas pasan pruebas contra PostgreSQL | Hecha |
| 2. Interfaz | Navegación completa, dashboard, modo oscuro | Todo indicador sale de la base | Hecha. El menú muestra solo los módulos que funcionan |
| 3. Núcleo | Ingresos, gastos, movimientos, transferencias, categorías, adjuntos | Registrar un gasto toma segundos y los saldos cuadran | Hecha. |
| 4. Automatización | Programaciones, calendario, notificaciones | Meses de 28 a 31 días y bisiestos probados, sin duplicados | Hecha |
| 5. Administración | Tarjetas, deudas, presupuestos, metas | Ningún pago se cuenta dos veces | Hecha |
| 6. Inteligencia | Reportes, proyección con escenarios, exportaciones | Los totales coinciden con el libro | Hecha |
| 7. Producción | Despliegue, correo, copias de seguridad, CSP estricta, revisión de seguridad | Criterios de aceptación de la sección 26 | Hecha. Publicarla requiere las cuentas del dueño: ver [DESPLIEGUE.md](DESPLIEGUE.md) |

## 6. Riesgos

### Financieros

| Riesgo | Prevención | Estado |
|---|---|---|
| Contar dos veces el pago de una tarjeta | El pago es transferencia, nunca gasto | Probado |
| Saldos corruptos por operaciones simultáneas | Actualización atómica y bloqueo en orden fijo | Probado |
| Errores de redondeo | `NUMERIC(18,2)`; en TypeScript, texto o Decimal | Probado |
| Presentar dinero esperado como disponible | Conceptos separados desde la base | Probado |
| Un cobro del día 31 que se desplaza después de febrero | `anchor_day` conserva el día original y cada fecha se calcula desde el inicio | Probado |
| Mezclar monedas en un total | Resumen por moneda; tasas con fecha | Probado |
| Contar un consumo con tarjeta y además su pago en la proyección | `cash_events` solo incluye el pago del corte | Probado |
| Una programación editada reescribe el pasado | Lo ejecutado es un movimiento independiente y la base impide cambiar su ocurrencia | Probado |

### Técnicos

| Riesgo | Prevención | Estado |
|---|---|---|
| Ver datos de otro usuario | RLS, claves compuestas y roles separados | Probado |
| Una tabla nueva sin RLS | Una prueba falla si falta la política | Probado |
| Identidad que queda en una conexión reutilizada | Usuario fijado solo durante la transacción | Probado |
| Desconocidos que se registran en la app publicada | `ALLOWED_EMAILS`; sin ella, solo se admite registro en localhost | Comprobado |
| Fuerza bruta contra la contraseña | Límite de intentos guardado en la base | Comprobado |
| Perder el acceso por olvidar la contraseña | Enlace por correo de un solo uso, que vence en una hora y cierra las sesiones | Comprobado con un proveedor simulado |
| Adjuntos privados accesibles por enlace | Archivo dentro de PostgreSQL con RLS y descarga autorizada | Probado |
| Una fórmula escondida en un texto exportado | El CSV la neutraliza; en Excel se guarda como texto | Probado |
| Pérdida de datos | Copia propia que se restaura al centavo, y copias del proveedor | Probado; las del proveedor se activan al publicar |
| Una copia manipulada altera los saldos o toca a otro usuario | La base la valida completa antes de aceptarla | Probado |
| Un script inyectado en la página | Política de contenido con clave por petición | Comprobado |
| Lentitud con muchos años de datos | Con 20,000 movimientos, la página más lenta tarda unos 0.2 s en local | Medido |

`npm audit` señala avisos moderados en `drizzle-kit`, a través de una versión antigua de esbuild. Es una herramienta de desarrollo que no se ejecuta en producción.
