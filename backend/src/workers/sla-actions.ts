import { logger } from "../config/logger";
import type { SlaJobData } from "./sla-queue";

export async function sendSlaWarning(data: SlaJobData): Promise<void> {
  logger.info(
    { ticketId: data.ticketId, organisationId: data.organisationId },
    "SLA warning"
  );
}

export async function escalateTicket(data: SlaJobData): Promise<void> {
  logger.info(
    { ticketId: data.ticketId, organisationId: data.organisationId },
    "SLA escalation"
  );
}
