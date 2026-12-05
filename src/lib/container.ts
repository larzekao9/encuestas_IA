// Único lugar donde se arman los proveedores y servicios
import { createAIProvider } from "@/integrations/ai";
import { createWhatsAppProvider } from "@/integrations/whatsapp";
import { createAlertModel } from "@/models/alert.model";
import { createAnalyticsModel } from "@/models/analytics.model";
import { createOrderModel } from "@/models/order.model";
import { createSurveyModel } from "@/models/survey.model";
import { createUserModel } from "@/models/user.model";
import { createWebhookModel } from "@/models/webhook.model";
import { createAiService } from "@/services/ai.service";
import { createOrderService } from "@/services/order.service";
import { createSurveyService } from "@/services/survey.service";
import { loadConfig } from "./config";
import { getDb } from "./db";
import { AppError } from "./errors";

export function getContainer() {
  const config = loadConfig();
  const db = getDb();
  const orderModel = createOrderModel(db);
  const surveys = createSurveyService({
    surveys: createSurveyModel(db),
    orders: orderModel,
    ai: createAiService(createAIProvider(config)),
    whatsapp: createWhatsAppProvider(config),
    expiryHours: config.SURVEY_EXPIRY_HOURS,
  });
  return {
    config,
    users: createUserModel(db),
    alerts: createAlertModel(db),
    webhookEvents: createWebhookModel(db),
    analytics: createAnalyticsModel(db),
    surveys,
    orders: createOrderService(orderModel, surveys),
  };
}

export function sessionSecret(): string {
  const secret = loadConfig().SESSION_SECRET;
  if (!secret || secret.length < 32) throw new AppError("Falta SESSION_SECRET (mínimo 32 caracteres)");
  return secret;
}
