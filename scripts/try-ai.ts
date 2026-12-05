// Prueba el proveedor de IA configurado en .env con casos de ejemplo
import "dotenv/config";
import { createAIProvider } from "@/integrations/ai";
import { loadConfig } from "@/lib/config";
import { createAiService } from "@/services/ai.service";

const ai = createAiService(createAIProvider(loadConfig()));
const productName = "SUPER POLLO";

console.log(await ai.productQuestion({ productName, category: "Avícola", guide: "Aceptación del alimento por las aves y estado del empaque." }));

const cases = [
  { deliveryScore: 5, productScore: 5, recommendScore: 10, customerText: "Todo excelente" },
  { deliveryScore: 2, productScore: 4, recommendScore: 6, customerText: "Llegó dos días tarde" },
  { deliveryScore: 5, productScore: 4, recommendScore: 9, customerText: "" },
  { deliveryScore: 3, productScore: 3, recommendScore: 7, customerText: "La bolsa estaba un poco rota" },
  { deliveryScore: 4, productScore: 2, recommendScore: 4, customerText: "Los pollos casi no quieren comerlo" },
  { deliveryScore: 5, productScore: 1, recommendScore: 1, customerText: "Abrí la bolsa y tenía moho" },
  { deliveryScore: 4, productScore: 1, recommendScore: 2, customerText: "La bolsa llegó rota y se me murieron tres pollos" },
];
for (const c of cases) {
  const a = await ai.analyze({ ...c, productName });
  console.log(`"${c.customerText}" -> ${a.sentimiento} | ${a.gravedad} | ${a.temas.join(", ") || "-"} | ${a.resumen}`);
}

console.log(await ai.followUp({
  deliveryScore: 4, productScore: 2, recommendScore: 5, productName, orderCode: "PED-1", asked: 0, transcript: [],
}));
console.log(await ai.followUp({
  deliveryScore: 4, productScore: 2, recommendScore: 5, productName, orderCode: "PED-1", asked: 1,
  transcript: [
    { author: "asistente", text: "¿Qué pasó con el producto?" },
    { author: "cliente", text: "Las aves casi no lo comen desde que abrí la bolsa nueva" },
  ],
}));
