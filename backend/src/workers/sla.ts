import "dotenv/config";
import { logger } from "../config/logger";
import { prisma } from "../config/prisma";
import { initSentry } from "../config/sentry";
import { createSlaWorker } from "./sla-worker";

initSentry();

const worker = createSlaWorker();
logger.info("SLA worker started");

async function shutDown(): Promise<void> {
  // close() waits for the job in progress to finish.
  await worker.close();
  await prisma.$disconnect();
  logger.info("SLA worker stopped");
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void shutDown().catch((err) =>
      logger.error({ err }, "SLA worker shutdown failed")
    );
  });
}
