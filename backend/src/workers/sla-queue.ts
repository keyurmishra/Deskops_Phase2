import { Queue, type JobsOptions } from "bullmq";
import { redisConnection } from "../services/attachment-storage";

export const SLA_QUEUE_NAME = "sla";

export type SlaJobName = "warning" | "escalation";

export interface SlaJobData {
  ticketId: string;
  organisationId: string;
}

// 4 attempts in total: the first try plus 3 retries, waiting 2s, 4s, then 8s.
export const SLA_JOB_OPTIONS = {
  attempts: 4,
  backoff: { type: "exponential", delay: 2000 },
  removeOnFail: false, // keep failed jobs in Redis
} satisfies JobsOptions;

export function createSlaQueue() {
  return new Queue<SlaJobData, void, SlaJobName>(SLA_QUEUE_NAME, {
    connection: redisConnection(),
    defaultJobOptions: SLA_JOB_OPTIONS,
  });
}