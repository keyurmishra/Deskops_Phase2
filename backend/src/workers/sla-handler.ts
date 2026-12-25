import type { Job } from "bullmq";
import type { SlaJobData, SlaJobName } from "./sla-queue";

export async function handleSlaJob(
  _job: Job<SlaJobData, void, SlaJobName>
): Promise<void> {
  // Empty for now. Later this will re-check the ticket before acting.
}