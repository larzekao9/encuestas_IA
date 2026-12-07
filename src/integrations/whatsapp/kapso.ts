import { AppError } from "@/lib/errors";
import type { Choice, FlowMessage, WhatsAppProvider } from "./types";

// Envío directo por la API de WhatsApp de Kapso (sin workflow ni plantilla).
// Solo funciona dentro de las 24 horas desde el último mensaje del cliente.
export class KapsoProvider implements WhatsAppProvider {
  readonly name = "kapso";
  readonly collectsByChat = true;

  constructor(
    private readonly apiKey: string,
    private readonly phoneNumberId: string,
    // Id del Flow en Meta; "draft" permite probar sin publicarlo
    private readonly flow?: { id: string; mode: "draft" | "published" },
  ) {}

  get supportsFlow() {
    return !!this.flow;
  }

  private async post(phone: string, content: Record<string, unknown>) {
    const response = await fetch(
      `https://api.kapso.ai/meta/whatsapp/v24.0/${this.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { "X-API-Key": this.apiKey, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ messaging_product: "whatsapp", to: phone.replace(/\D/g, ""), ...content }),
      },
    );
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new AppError(`Kapso respondió ${response.status}: ${detail}`, 502);
    }
  }

  // La invitación es la primera pregunta: la envía el servicio con sendChoices
  async sendInvitation() {
    return {};
  }

  sendText(phone: string, text: string) {
    return this.post(phone, { type: "text", text: { body: text } });
  }

  sendChoices(phone: string, text: string, choices: Choice[]) {
    return this.post(phone, {
      type: "interactive",
      interactive: {
        type: "list",
        body: { text },
        action: { button: "Elegir respuesta", sections: [{ title: "Opciones", rows: choices }] },
      },
    });
  }

  sendFlow(phone: string, { body, cta, token, screen, data }: FlowMessage) {
    if (!this.flow) throw new AppError("Falta KAPSO_FLOW_ID");
    return this.post(phone, {
      type: "interactive",
      interactive: {
        type: "flow",
        body: { text: body },
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_id: this.flow.id,
            flow_cta: cta.slice(0, 30),
            flow_token: token,
            mode: this.flow.mode,
            flow_action: "navigate",
            flow_action_payload: { screen, data },
          },
        },
      },
    });
  }

  // Sin workflow no hay nada que derivar en Kapso: la alerta queda en el dashboard
  async handoff() {}
}
