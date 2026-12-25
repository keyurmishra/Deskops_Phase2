import { Queue, Worker, type Job, type Processor } from "bullmq";
import { logger } from "../config/logger";
import { captureExceptionWithContext } from "../config/sentry";
import { redisConnection } from "../services/attachment-storage";
import { handleSlaJob } from "./sla-handler";
import { SLA_QUEUE_NAME, type SlaJobData, type SlaJobName } from "./sla-queue";

type SlaJob = Job<SlaJobData, void, SlaJobName>;

interface SlaWorkerOptions {
  queueName?: string;
  handler?: Processor<SlaJobData, void, SlaJobName>;
}

export function createSlaWorker({
  queueName = SLA_QUEUE_NAME,
  handler = handleSlaJob,
}: SlaWorkerOptions = {}) {
  const worker = new Worker<SlaJobData, void, SlaJobName>(queueName, handler, {
    connection: redisConnection(),
  });

  worker.on("failed", (job, error) => {
    const organisationId = job?.data.organisationId;
    logger.error(
      {
        err: error,
        jobId: job?.id,
        jobName: job?.name,
        ticketId: job?.data.ticketId,
        organisationId,
        attemptsMade: job?.attemptsMade,
      },
      "SLA job failed"
    );
    captureExceptionWithContext(error, { organisationId });

    // BullMQ sets finishedOn only when no retries are left.
    if (job?.finishedOn) {
      void moveToDeadLetterQueue(`${queueName}-dlq`, job, error);
    }
  });
  worker.on("error", (err) => logger.error({ err }, "SLA worker error"));

  return worker;
}

async function moveToDeadLetterQueue(
  deadLetterQueueName: string,
  job: SlaJob,
  error: Error
): Promise<void> {
  const deadLetterQueue = new Queue(deadLetterQueueName, {
    connection: redisConnection(),
  });
  try {
    await deadLetterQueue.add(job.name, {
      ...job.data,
      originalJobId: job.id,
      failedReason: error.message,
      attemptsMade: job.attemptsMade,
    });
  } catch (err) {
    logger.error(
      { err, jobId: job.id },
      "Failed adding SLA job to the dead-letter queue"
    );
  } finally {
    await deadLetterQueue.close();
  }
}
