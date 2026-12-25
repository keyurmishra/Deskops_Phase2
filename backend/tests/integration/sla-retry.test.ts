import { randomUUID } from "node:crypto";
import { Queue } from "bullmq";
import { afterEach, describe, expect, it, vi } from "vitest";
import { redisConnection } from "../../src/services/attachment-storage";
import {
  createSlaQueue,
  SLA_JOB_OPTIONS,
  type SlaJobData,
  type SlaJobName,
} from "../../src/workers/sla-queue";
import { createSlaWorker } from "../../src/workers/sla-worker";

const FIRST_WAIT_MS = 200;
const WAIT_OPTIONS = { timeout: 8_000, interval: 25 };
const data: SlaJobData = { ticketId: "ticket-1", organisationId: "org-1" };

describe("sla retries", () => {
  let queue: Queue<SlaJobData, void, SlaJobName> | undefined;
  let deadLetterQueue: Queue | undefined;
  let worker: ReturnType<typeof createSlaWorker> | undefined;

  // Each test gets its own queues, so it never touches the real "sla" queue.
  function setUp(handler: () => Promise<void>) {
    const queueName = `sla-test-${randomUUID()}`;
    const connection = redisConnection();
    queue = new Queue(queueName, {
      connection,
      defaultJobOptions: {
        ...SLA_JOB_OPTIONS,
        backoff: { ...SLA_JOB_OPTIONS.backoff, delay: FIRST_WAIT_MS },
      },
    });
    deadLetterQueue = new Queue(`${queueName}-dlq`, { connection });
    worker = createSlaWorker({ queueName, handler });
    return { queue, deadLetterQueue };
  }

  afterEach(async () => {
    await worker?.close();
    // obliterate removes only the keys of this one queue.
    await queue?.obliterate({ force: true });
    await deadLetterQueue?.obliterate({ force: true });
    await queue?.close();
    await deadLetterQueue?.close();
    worker = queue = deadLetterQueue = undefined;
  });

  it("completes on the 3rd attempt, waiting longer before each retry", async () => {
    const attemptTimes: number[] = [];
    const { queue, deadLetterQueue } = setUp(async () => {
      attemptTimes.push(Date.now());
      if (attemptTimes.length < 3) throw new Error("temporary failure");
    });

    const { id } = await queue.add("warning", data);
    await vi.waitFor(async () => {
      expect(await queue.getJobState(id!)).toBe("completed");
    }, WAIT_OPTIONS);

    expect(attemptTimes).toHaveLength(3);
    const firstWait = attemptTimes[1] - attemptTimes[0];
    const secondWait = attemptTimes[2] - attemptTimes[1];
    // The wait should double. 1.5x leaves room for timing noise but rejects a fixed wait.
    expect(secondWait).toBeGreaterThan(firstWait * 1.5);
    expect(await deadLetterQueue.count()).toBe(0);
  }, 10_000);

  it("stops after 4 attempts and lands in the dead-letter queue", async () => {
    const handler = vi.fn(async () => {
      throw new Error("permanent failure");
    });
    const { queue, deadLetterQueue } = setUp(handler);

    const { id } = await queue.add("escalation", data);
    await vi.waitFor(async () => {
      expect(await deadLetterQueue.count()).toBe(1);
    }, WAIT_OPTIONS);

    expect(handler).toHaveBeenCalledTimes(4);
    // "failed" is a final state: no more retries, and the job is kept in Redis.
    expect(await queue.getJobState(id!)).toBe("failed");
    const [deadJob] = await deadLetterQueue.getWaiting();
    expect(deadJob.name).toBe("escalation");
    expect(deadJob.data).toEqual({
      ...data,
      originalJobId: id,
      failedReason: "permanent failure",
      attemptsMade: 4,
    });
  }, 10_000);

  it("gives the real queue 4 attempts with exponential backoff", async () => {
    const realQueue = createSlaQueue();
    try {
      expect(realQueue.defaultJobOptions).toMatchObject({
        attempts: 4,
        backoff: { type: "exponential", delay: 2000 },
        removeOnFail: false,
      });
    } finally {
      await realQueue.close();
    }
  });
});
