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

## WhatsApp real (sandbox de Kapso)

El sandbox no admite plantillas: la encuesta se hace pregunta por pregunta en el chat
y solo llega a números activados en las últimas 24 horas.

1. En `.env`: `WHATSAPP_PROVIDER=kapso`, `KAPSO_API_KEY`, `KAPSO_PHONE_NUMBER_ID`
   (el del sandbox) y `KAPSO_WEBHOOK_SECRET` (`openssl rand -hex 32`).
2. Activar el número de prueba en Kapso → WhatsApp → Sandbox.
3. `npm run dev`, `npm run webhook:proxy` y `cloudflared tunnel --url http://localhost:3001`.
4. `npm run webhook:register -- <URL del túnel>` (crea o actualiza el webhook).

El proxy expone solo el webhook. La URL del túnel cambia cada vez que se reinicia.
Para volver al simulador: `WHATSAPP_PROVIDER=mock`.

## Entregas desde el sistema externo (DMS)

Cuando el distribuidor entrega un pedido, el sistema de entregas llama a
`POST /api/integraciones/entregas`. Se crea el pedido ya entregado y sale la encuesta.

- En `.env`: `INTEGRATION_API_KEY` (`openssl rand -hex 32`). Se envía en la cabecera `x-api-key`.
- Con `npm run demo` el túnel expone esta ruta y el webhook de Kapso; nada más.
- Repetir el mismo `codigo` no crea otro pedido ni otra encuesta.
- Cliente, distribuidor y productos que no existan se crean solos (productos en la categoría "General").
- `carnet`, `total` y el `codigo` de cada producto se aceptan, pero no se guardan.
- `whatsapp` es opcional y vale `true` por defecto; con `false` no se envía encuesta.
- Teléfono: `+59171234567` o solo `71234567` (se completa con +591).

```bash
curl -X POST https://<túnel>/api/integraciones/entregas \
  -H "x-api-key: <INTEGRATION_API_KEY>" -H "content-type: application/json" \
  -d '{
    "codigo": "DMS-0001",
    "cliente": { "nombre": "Juan Pérez", "telefono": "+59171234567", "carnet": "1234567" },
    "distribuidor": "Carlos Mamani",
    "total": 350,
    "productos": [
      { "codigo": "A001", "nombre": "Alimento para peces 25 kg", "cantidad": 2 },
      { "codigo": "B002", "nombre": "Sal mineral 10 kg", "cantidad": 1 }
    ]
  }'
```

Respuesta: `201` si creó el pedido, `200` si ya existía; `{ "ok": true, "pedidoId": "…", "creado": true, "encuesta": "sent" }`.
`encuesta` puede ser `sent`, `already_sent`, `no_consent` o `failed`. Errores: `400` (datos, con `detalles`),
`401` (clave), `503` (sin `INTEGRATION_API_KEY`).

## Encuesta como formulario de WhatsApp (Flow)

En vez de preguntar una por una en el chat, la encuesta puede abrirse como un formulario
de WhatsApp (dos pantallas, con estrellas, criterios propios y comentario). Las respuestas
entran a la misma encuesta y la IA sigue igual: análisis, alerta y repregunta por chat.

- El JSON del formulario es fijo: `npm run flow:json` lo escribe en `kapso/encuesta-flow.json`.
  Los textos de cada encuesta (preguntas, productos, criterios del panel) viajan en cada envío,
  así que cambiar la encuesta en el panel **no** obliga a publicar otra versión.
- Caben hasta 4 productos y 8 criterios propios; un pedido que no quepa sigue por chat.
- En `.env`: `KAPSO_FLOW_ID` (id del Flow en Meta) y `KAPSO_FLOW_MODE` (`draft` para probar
  sin publicar, `published` para el flujo real). Sin `KAPSO_FLOW_ID` todo sigue por chat.
- Fuera de las 24 horas, Meta exige enviar el Flow dentro de una plantilla aprobada.
