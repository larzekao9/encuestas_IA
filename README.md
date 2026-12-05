# PROANI · Encuestas postventa (demo)

Demo con **datos ficticios**. Estado: fases 1 a 4 (sin los reportes). Falta Kapso (fase 5).

## Recorrido

1. Entrar en http://localhost:3000 con `ADMIN_EMAIL` y `ADMIN_PASSWORD` de `.env`.
2. **Pedidos → Nuevo pedido** (teléfono ficticio, con consentimiento).
3. **En camino** y luego **Entregado**: se crea y "envía" la encuesta.
4. Abrir el enlace **Enviada** (simulador de WhatsApp) y responder como el cliente.
5. Revisar **Dashboard** y **Alertas**.

## IA

`AI_PROVIDER=ollama` usa el modelo local `OLLAMA_MODEL`; `anthropic` requiere
`ANTHROPIC_API_KEY` (no probado todavía con una clave real); `mock` no usa modelo.
`npm run ai:try` prueba el proveedor configurado.

## Requisitos

Node 22 o superior y PostgreSQL 16.

## Puesta en marcha

```bash
npm install
cp .env.example .env      # completar DATABASE_URL, TEST_DATABASE_URL, SESSION_SECRET y ADMIN_PASSWORD
createdb proani_encuestas
createdb proani_encuestas_test
npm run db:deploy
npm run db:generate
npm run db:seed
npm run dev               # http://localhost:3000
```

## Probar

```bash
npm test
npm run typecheck
npm run products:import -- data/productos.csv
npx prisma studio         # ver las tablas
```

El CSV de productos tiene las columnas `nombre,categoria,especie,descripcion`
(coma o punto y coma). La categoría debe existir; si hay un error no se importa nada.

## Estructura

`src/app` rutas · `src/controllers` validación · `src/services` reglas de negocio ·
`src/models` acceso a datos · `src/views` pantallas · `src/integrations` proveedores ·
`src/lib` configuración, errores y logs.
