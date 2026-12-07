import type { Config } from "@/lib/config";
import { AppError } from "@/lib/errors";
import { KapsoProvider } from "./kapso";
import { MockWhatsAppProvider } from "./mock";
import type { WhatsAppProvider } from "./types";

export function createWhatsAppProvider(config: Config): WhatsAppProvider {
  if (config.WHATSAPP_PROVIDER === "mock") return new MockWhatsAppProvider();
  if (!config.KAPSO_API_KEY || !config.KAPSO_PHONE_NUMBER_ID) {
    throw new AppError("Faltan KAPSO_API_KEY o KAPSO_PHONE_NUMBER_ID");
  }
  const flow = config.KAPSO_FLOW_ID ? { id: config.KAPSO_FLOW_ID, mode: config.KAPSO_FLOW_MODE } : undefined;
  return new KapsoProvider(config.KAPSO_API_KEY, config.KAPSO_PHONE_NUMBER_ID, flow);
}
