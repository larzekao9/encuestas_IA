// Única puerta que se expone por el túnel: reenvía el webhook y nada más.
// Así el panel con datos de clientes no queda accesible desde internet.
import { createServer } from "node:http";

// Webhook de Kapso y entrada de entregas del sistema externo (esta pide x-api-key)
const PATHS = ["/api/webhooks/kapso", "/api/integraciones/entregas"];
const PORT = Number(process.env.PROXY_PORT ?? 3001);

createServer(async (req, res) => {
  if (req.method !== "POST" || !PATHS.includes(req.url)) return res.writeHead(404).end();
  const PATH = req.url;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) return res.writeHead(413).end();
    chunks.push(chunk);
  }
  const headers = Object.fromEntries(
    Object.entries(req.headers).filter(([name]) => name === "content-type" || name.startsWith("x-")),
  );
  delete headers["x-forwarded-host"];
  try {
    const reply = await fetch(`http://localhost:3000${PATH}`, { method: "POST", headers, body: Buffer.concat(chunks) });
    res.writeHead(reply.status).end(await reply.text());
  } catch {
    res.writeHead(502).end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Proxy del webhook en el puerto ${PORT}`));
