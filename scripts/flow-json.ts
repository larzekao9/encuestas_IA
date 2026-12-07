// Escribe kapso/encuesta-flow.json: el JSON del formulario de WhatsApp (Flow) de la encuesta.
// Se sube una vez a Kapso; los textos de cada encuesta viajan con cada envío.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildFlowJson } from "../src/services/survey-flow";

mkdirSync("kapso", { recursive: true });
writeFileSync("kapso/encuesta-flow.json", `${JSON.stringify(buildFlowJson(), null, 2)}\n`);
console.log("Escrito kapso/encuesta-flow.json");
