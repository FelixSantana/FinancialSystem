# Finanzas Pro

Aplicación web para administrar finanzas personales en pesos dominicanos (RD$).

**Estado: las siete fases están terminadas.** Incluye dashboard, movimientos, transferencias, programaciones recurrentes, calendario, notificaciones, tarjetas de crédito, deudas, presupuestos, metas de ahorro, reportes, proyección con escenarios, exportación a Excel, CSV y PDF, comprobantes, copias de seguridad que se restauran y seguridad de la cuenta. Las decisiones están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md); para ponerla en internet, sigue [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).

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
- Al publicar, define `ALLOWED_EMAILS` con tu correo. Sin ella, nadie puede registrarse. Para abrir el registro a cualquiera, mira `OPEN_REGISTRATION` en [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md).
- Para recuperar la contraseña hace falta un proveedor de correo (`RESEND_API_KEY`). Sin él, guárdala en un gestor.
- La copia que se descarga desde Configuración no está cifrada y contiene todo.
- Si no publicas en Vercel, pon delante un proxy que escriba `X-Forwarded-For`: el límite de intentos cuenta por esa dirección.
