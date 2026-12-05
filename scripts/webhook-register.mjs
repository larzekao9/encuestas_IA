// Registra (o actualiza) en Kapso el webhook del número configurado en .env.
// Uso: npm run webhook:register -- https://xxxx.trycloudflare.com
import "dotenv/config";

const { KAPSO_API_KEY, KAPSO_PHONE_NUMBER_ID, KAPSO_WEBHOOK_SECRET } = process.env;
const base = process.argv[2];
if (!base?.startsWith("https://")) throw new Error("Pase la URL https del túnel");
if (!KAPSO_API_KEY || !KAPSO_PHONE_NUMBER_ID || !KAPSO_WEBHOOK_SECRET) {
  throw new Error("Faltan variables KAPSO_* en .env");
}

const url = new URL("/api/webhooks/kapso", base).href;
const api = `https://api.kapso.ai/platform/v1/whatsapp/phone_numbers/${KAPSO_PHONE_NUMBER_ID}/webhooks`;
const headers = { "X-API-Key": KAPSO_API_KEY, "Content-Type": "application/json" };

async function call(target, options) {
  const response = await fetch(target, { ...options, headers });
  if (!response.ok) throw new Error(`Kapso respondió ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

// Reutiliza el webhook de una ejecución anterior (la URL del túnel cambia)
const { data = [] } = await call(api);
const previous = data.find((w) => w.url.endsWith("/api/webhooks/kapso"));
await call(previous ? `${api}/${previous.id}` : api, {
  method: previous ? "PATCH" : "POST",
  body: JSON.stringify({
    whatsapp_webhook: {
      url,
      secret_key: KAPSO_WEBHOOK_SECRET,
      events: ["whatsapp.message.received"],
      payload_version: "v2",
      active: true,
    },
  }),
});
console.log(`Webhook ${previous ? "actualizado" : "creado"}: ${url}`);
