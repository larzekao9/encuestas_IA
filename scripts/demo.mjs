// Deja todo listo para la demostración: revisa la configuración, levanta la aplicación,
// el proxy del webhook y el túnel, y registra la dirección nueva en Kapso.
// Uso: npm run demo            (levanta todo y se queda corriendo; Ctrl+C lo detiene)
//      npm run demo -- --check (solo revisa, no levanta nada)
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";

const env = process.env;
const checkOnly = process.argv.includes("--check");
const APP = "http://localhost:3000";
const APP_PORT = 3000;
const PROXY_PORT = Number(env.PROXY_PORT ?? 3001);
const WEBHOOK_PATH = "/api/webhooks/kapso";
const WHATSAPP_NUMBER = "+591 65035771";

const say = (text = "") => console.log(text);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let problems = 0;
const good = (text) => say(`  ✔ ${text}`);
const warn = (text) => say(`  ! ${text}`);
const bad = (text) => {
  problems++;
  say(`  ✘ ${text}`);
};

const listening = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

async function waitFor(test, tries, delay = 1000) {
  for (let i = 0; i < tries; i++) {
    if (await test()) return true;
    await sleep(delay);
  }
  return false;
}

// ---------- 1. Revisión ----------
async function preflight() {
  say("\n1. Revisando la configuración");

  Number(process.versions.node.split(".")[0]) >= 22 ? good(`Node ${process.versions.node}`) : bad("Hace falta Node 22 o superior");
  (env.SESSION_SECRET ?? "").length >= 32 ? good("SESSION_SECRET") : bad("SESSION_SECRET: mínimo 32 caracteres");
  env.ADMIN_PASSWORD ? good("Usuario del panel") : warn("Sin ADMIN_PASSWORD en .env (se necesita para el seed, no para la demo)");

  try {
    const url = new URL(env.DATABASE_URL);
    (await listening(Number(url.port || 5432))) ? good("Base de datos encendida") : bad(`PostgreSQL no responde en el puerto ${url.port || 5432}`);
  } catch {
    bad("DATABASE_URL no es válida");
  }

  if (env.WHATSAPP_PROVIDER !== "kapso") bad('WHATSAPP_PROVIDER debe ser "kapso" (ahora es mock: no se enviaría nada)');
  else good("WhatsApp por Kapso");
  for (const name of ["KAPSO_API_KEY", "KAPSO_PHONE_NUMBER_ID", "KAPSO_WEBHOOK_SECRET"]) {
    env[name] ? good(name) : bad(`Falta ${name}`);
  }

  env.INTEGRATION_API_KEY ? good("INTEGRATION_API_KEY (entrada de entregas del DMS)") : warn("Sin INTEGRATION_API_KEY: el sistema de entregas no podrá enviar pedidos");

  if (!env.KAPSO_FLOW_ID) warn("Sin KAPSO_FLOW_ID: la encuesta irá por chat, sin formulario");
  else if (env.KAPSO_FLOW_MODE === "draft") warn("KAPSO_FLOW_MODE=draft: se verá el mensaje de prueba de Meta. Para la demo usar published");
  else good(`Formulario publicado (flow ${env.KAPSO_FLOW_ID})`);

  if (env.KAPSO_API_KEY && env.KAPSO_PHONE_NUMBER_ID) {
    try {
      const response = await fetch(
        `https://api.kapso.ai/platform/v1/whatsapp/phone_numbers/${env.KAPSO_PHONE_NUMBER_ID}/webhooks`,
        { headers: { "X-API-Key": env.KAPSO_API_KEY }, signal: AbortSignal.timeout(15_000) },
      );
      response.ok ? good("Kapso responde y reconoce el número") : bad(`Kapso respondió ${response.status}: revisar KAPSO_API_KEY y KAPSO_PHONE_NUMBER_ID`);
    } catch {
      bad("No hay conexión con Kapso (¿internet?)");
    }
  }

  const provider = env.AI_PROVIDER || "anthropic";
  if (provider === "mock") warn("IA en modo mock: respuestas de ejemplo, sin modelo real");
  else if (provider === "anthropic") {
    env.ANTHROPIC_API_KEY ? good("IA: Anthropic") : warn("Sin ANTHROPIC_API_KEY: la IA usará los textos de respaldo");
  } else {
    try {
      const url = env.OLLAMA_URL || "http://localhost:11434";
      const tags = await (await fetch(new URL("/api/tags", url), { signal: AbortSignal.timeout(5000) })).json();
      const model = env.OLLAMA_MODEL || "qwen3:8b";
      tags.models?.some((m) => m.name === model || m.name.startsWith(`${model}:`))
        ? good(`IA: Ollama con ${model}`)
        : bad(`Ollama no tiene el modelo ${model} (ollama pull ${model})`);
    } catch {
      bad("Ollama no responde: abrir la aplicación Ollama");
    }
  }

  spawnSync("cloudflared", ["--version"], { stdio: "ignore" }).status === 0
    ? good("cloudflared instalado")
    : bad("Falta cloudflared (brew install cloudflared)");

  if (problems) {
    say(`\nHay ${problems} problema(s) que corregir antes de la demostración.`);
    process.exit(1);
  }
}

// ---------- 2. Procesos ----------
const children = [];
let stopping = false;

function run(label, command, args) {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], env });
  const print = (data) =>
    data
      .toString()
      .split("\n")
      .filter(Boolean)
      .forEach((line) => console.log(`  [${label}] ${line}`));
  child.stdout.on("data", print);
  child.stderr.on("data", print);
  children.push(child);
  return child;
}

function stopAll() {
  if (stopping) return;
  stopping = true;
  say("\nDeteniendo lo que levantó la demostración…");
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

async function startApp() {
  if (await listening(APP_PORT)) return good("La aplicación ya estaba encendida (se reutiliza)");
  run("app", "npm", ["run", "dev"]);
  (await waitFor(() => fetch(`${APP}/login`).then((r) => r.ok).catch(() => false), 60, 1000))
    ? good(`Aplicación lista en ${APP}`)
    : (bad("La aplicación no arrancó en 60 segundos"), stopAll());
}

async function startProxy() {
  if (await listening(PROXY_PORT)) return good("Proxy del webhook ya estaba encendido (se reutiliza)");
  run("proxy", process.execPath, ["scripts/webhook-proxy.mjs"]);
  (await waitFor(() => listening(PROXY_PORT), 10, 500)) ? good("Proxy del webhook encendido") : (bad("El proxy no arrancó"), stopAll());
}

let lastCheck = "";

// 401 (sin firma, la aplicación rechaza) prueba que el túnel, el proxy y la aplicación están enlazados
// Si el DNS de esta red (p. ej. el punto de acceso del celular) no conoce aún el nombre nuevo,
// se pregunta a Cloudflare por DNS-sobre-HTTPS: si existe, el túnel está bien y Meta/Kapso lo
// alcanzarán desde fuera aunque este equipo no lo resuelva.
const resolvesPublicly = (host) =>
  fetch(`https://1.1.1.1/dns-query?name=${host}&type=A`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) })
    .then((r) => r.json())
    .then((j) => j.Status === 0 && (j.Answer?.length ?? 0) > 0)
    .catch(() => false);

let dnsWarned = false;
const tunnelWorks = (url) =>
  fetch(`${url}${WEBHOOK_PATH}`, { method: "POST", signal: AbortSignal.timeout(10_000) })
    .then((r) => ((lastCheck = `respondió ${r.status}`), r.status === 401))
    .catch(async (e) => {
      lastCheck = `error: ${e.cause?.code ?? e.message}`;
      if (e.cause?.code === "ENOTFOUND" && (await resolvesPublicly(new URL(url).hostname))) {
        if (!dnsWarned) (dnsWarned = true), warn("El DNS de esta red no resuelve el túnel todavía, pero existe en Internet. Se continúa.");
        return true;
      }
      return false;
    });

let tunnelUrl = "";

// Abre un túnel y devuelve su dirección (null si no se pudo)
async function launchTunnel() {
  // El ^ evita que coincida con otros procesos que solo mencionan el comando
  spawnSync("pkill", ["-f", `^cloudflared tunnel --url http://localhost:${PROXY_PORT}`]);
  await sleep(500);
  const tunnel = spawn("cloudflared", ["tunnel", "--url", `http://localhost:${PROXY_PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
  children.push(tunnel);
  let output = "";

  const url = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(""), 30_000);
    const read = (data) => {
      output += data.toString();
      // La dirección del túnel, no la de la API de Cloudflare
      const found = [...output.matchAll(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com/g)].find((m) => m[1] !== "api");
      if (found) (clearTimeout(timer), resolve(found[0]));
    };
    tunnel.stdout.on("data", read);
    tunnel.stderr.on("data", read);
  });
  if (!url) {
    if (output.includes("429")) {
      warn("Cloudflare limita los túneles gratuitos si se piden muchos seguidos. Esperando para reintentar…");
    } else {
      warn("cloudflared no entregó una dirección. Última salida:");
      output.trim().split("\n").slice(-6).forEach((line) => say(`      ${line.slice(0, 150)}`));
    }
    tunnel.kill("SIGTERM");
    return null;
  }
  return { url, tunnel };
}

// Abre el túnel (con reintentos), espera a que responda y registra la dirección en Kapso
async function openTunnel() {
  let opened = null;
  for (let attempt = 1; attempt <= 5 && !opened; attempt++) {
    if (attempt > 1) {
      say(`  Reintento ${attempt} de 5 en 20 segundos…`);
      await sleep(20_000);
    }
    opened = await launchTunnel();
  }
  if (!opened) return bad("No se pudo abrir el túnel de Cloudflare");
  const { url, tunnel } = opened;

  if (!(await waitFor(() => tunnelWorks(url), 50, 2000))) {
    tunnel.kill("SIGTERM");
    return bad(`El túnel ${url} no responde (${lastCheck})`);
  }
  good(`Túnel listo: ${url}`);

  const registered = spawnSync(process.execPath, ["scripts/webhook-register.mjs", url], { stdio: "inherit", env });
  if (registered.status !== 0) return bad("No se pudo registrar el webhook en Kapso");
  tunnelUrl = url;
  good("Webhook registrado en Kapso");

  // Si el túnel se cae a mitad de la demostración, se abre otro y se vuelve a registrar
  tunnel.once("exit", () => {
    if (stopping) return;
    say("\n  ! El túnel se cayó: abriendo uno nuevo…");
    tunnelUrl = "";
    openTunnel().then(() => tunnelUrl && say(`  ✔ Túnel nuevo registrado: ${tunnelUrl}`));
  });
}

function checklist() {
  say(`
══════════════════════════════════════════════════════════════
  TODO LISTO PARA LA DEMOSTRACIÓN
══════════════════════════════════════════════════════════════
  Panel:   ${APP}   (usuario: ${env.ADMIN_EMAIL ?? "ADMIN_EMAIL"})
  Túnel:   ${tunnelUrl}

  ANTES de empezar, con CADA persona que va a recibir la encuesta:
   1. Que le escriba cualquier mensaje a WhatsApp ${WHATSAPP_NUMBER}.
      Sin eso WhatsApp no deja enviarle nada (ventana de 24 horas).
   2. Anotar su teléfono con código de país, por ejemplo +59171234567.

  DURANTE la demostración, por cada persona:
   1. Panel → Pedidos → Nuevo pedido. Teléfono de esa persona y marcar
      el consentimiento de WhatsApp.
   2. Pulsar "En camino" y luego "Entregado".
   3. La persona recibe el botón "Responder encuesta" y lo completa.
   4. Para mostrar a la IA: que escriba un comentario con un problema
      (por ejemplo "mi perro se enfermó con el alimento") y que
      responda a las preguntas de seguimiento.
   5. En el panel: Alertas, Dashboard y Reporte con IA.

  Para terminar: Ctrl+C en esta terminal.
  Mantener esta ventana abierta y el computador sin apagarse.
══════════════════════════════════════════════════════════════`);
}

// ---------- Programa ----------
await preflight();
if (checkOnly) {
  say("\nTodo en orden. (Solo se revisó: no se levantó nada.)");
  process.exit(0);
}

// Que el Mac no se duerma mientras corre la demostración
if (process.platform === "darwin") {
  const awake = spawn("caffeinate", ["-dims", "-w", String(process.pid)], { stdio: "ignore" });
  awake.unref();
}

say("\n2. Levantando la aplicación y el proxy");
await startApp();
await startProxy();

say("\n3. Abriendo el túnel y registrando el webhook");
await openTunnel();
if (!tunnelUrl) {
  say("\nNo quedó listo. Revisa los mensajes de arriba.");
  stopAll();
} else {
  checklist();
}
