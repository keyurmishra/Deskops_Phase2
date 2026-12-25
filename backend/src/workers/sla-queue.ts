import { Queue } from "bullmq";
import { redisConnection } from "../services/attachment-storage";

export const SLA_QUEUE_NAME = "sla";

export type SlaJobName = "warning" | "escalation";

export interface SlaJobData {
  ticketId: string;
  organisationId: string;
}

export function createSlaQueue() {
  return new Queue<SlaJobData, void, SlaJobName>(SLA_QUEUE_NAME, {
    connection: redisConnection(),
  });
}