import type { Config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { MockWhatsAppProvider } from "./mock";
import type { WhatsAppProvider } from "./types";

export function createWhatsAppProvider(config: Config): WhatsAppProvider {
  if (config.WHATSAPP_PROVIDER === "mock") return new MockWhatsAppProvider();
  throw new AppError("El proveedor Kapso se construye en la fase 5. Use WHATSAPP_PROVIDER=mock.");
}
