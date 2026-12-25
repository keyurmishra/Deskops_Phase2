import type { Job } from "bullmq";
import { prisma } from "../config/prisma";
import { escalateTicket, sendSlaWarning } from "./sla-actions";
import type { SlaJobData, SlaJobName } from "./sla-queue";

export async function handleSlaJob(
  job: Job<SlaJobData, void, SlaJobName>
): Promise<void> {
  const { ticketId, organisationId } = job.data;

  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, organisationId },
    select: { status: true, mergedIntoTicketId: true },
  });

  if (
    !ticket ||
    ticket.status === "RESOLVED" ||
    ticket.status === "CLOSED" ||
    ticket.mergedIntoTicketId
  ) {
    return;
  }

  // On-hold tickets are not handled yet, so they are treated like open tickets.
  if (job.name === "warning") {
    await sendSlaWarning(job.data);
  } else if (job.name === "escalation") {
    await escalateTicket(job.data);
  }
}
