import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSlaQueue } from "../../src/workers/sla-queue";

describe("sla queue", () => {
  const jobId = `test-${randomUUID()}-warning`;
  let queue: ReturnType<typeof createSlaQueue>;

  beforeAll(() => {
    queue = createSlaQueue();
  });

  afterAll(async () => {
    await queue.remove(jobId);
    await queue.close();
  });

  it("keeps a delayed job in the delayed state in Redis", async () => {
    await queue.add(
      "warning",
      { ticketId: "ticket-1", organisationId: "org-1" },
      { jobId, delay: 60_000 }
    );

    const savedJob = await queue.getJob(jobId);

    expect(savedJob?.name).toBe("warning");
    expect(savedJob?.delay).toBe(60_000);
    expect(await savedJob?.getState()).toBe("delayed");
  });
});