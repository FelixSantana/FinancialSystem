# Finanzas Pro

Aplicación web para administrar finanzas personales en pesos dominicanos (RD$).

**Estado: Fases 1 a 6 terminadas.** Funcionan el dashboard, los movimientos, ingresos, gastos, transferencias, programaciones recurrentes, calendario financiero, notificaciones dentro de la aplicación, tarjetas de crédito, deudas, presupuestos, metas de ahorro, reportes, proyección con escenarios, avisos de posible faltante, exportación a Excel, CSV y PDF, tasas de cambio, buscador general, cuentas, ajustes de saldo, comprobantes adjuntos, categorías, tema claro y oscuro y los datos de demostración (se cargan y se eliminan desde Configuración). Falta la preparación para producción (Fase 7). El plan y las decisiones están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Ejecutar en tu computadora

Necesitas Node.js 22.18 o posterior y Docker.

```bash
npm install
cp .env.example .env.local
```

En `.env.local`, cambia las dos claves de ejemplo y pon en `BETTER_AUTH_SECRET` el resultado de:

```bash
openssl rand -base64 32
```

Después:

```bash
npm run db:up
npm run db:setup
npm run dev
```

Abre http://localhost:3000 y crea tu cuenta.

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | Desarrollo |
| `npm run build` y `npm start` | Versión de producción |
| `npm run typecheck` | Comprobar tipos |
| `npm test` | Pruebas unitarias y de integración |
| `npm run db:generate` | Generar una migración al cambiar `src/db/schema.ts` |
| `npm run db:migrate` | Aplicar migraciones |

Las pruebas borran y recrean la base `finanzas_test`. Créala una vez:

```bash
docker compose exec db createdb -U finanzas_owner finanzas_test
```

Para usar otra, define `TEST_DATABASE_URL`; se rechaza cualquier base cuyo nombre no termine en `_test`.

## Al agregar una tabla

Una migración nueva debe activar RLS, crear su política y conceder permisos a `finanzas_app`. Si falta la política, `npm test` falla.

## Seguridad

- `MIGRATION_DATABASE_URL` es el rol dueño: no la configures en el servidor web.
- Al publicar, define `ALLOWED_EMAILS` con tu correo. Sin ella, nadie puede registrarse.
- Todavía no hay recuperación de contraseña: guárdala en un gestor.
