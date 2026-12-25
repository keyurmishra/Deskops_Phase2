import type { Job } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst, sendSlaWarning, escalateTicket } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  sendSlaWarning: vi.fn(),
  escalateTicket: vi.fn(),
}));

vi.mock("../config/prisma", () => ({ prisma: { ticket: { findFirst } } }));
vi.mock("./sla-actions", () => ({ sendSlaWarning, escalateTicket }));

import { handleSlaJob } from "./sla-handler";
import type { SlaJobData, SlaJobName } from "./sla-queue";

const data: SlaJobData = { ticketId: "ticket-1", organisationId: "org-1" };
const openTicket = { status: "IN_PROGRESS", mergedIntoTicketId: null };

function makeJob(name: SlaJobName) {
  return { name, data } as Job<SlaJobData, void, SlaJobName>;
}

describe("handleSlaJob", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe.each([
    { name: "warning", rightAction: sendSlaWarning, otherAction: escalateTicket },
    { name: "escalation", rightAction: escalateTicket, otherAction: sendSlaWarning },
  ] as const)("$name job", ({ name, rightAction, otherAction }) => {
    it.each([
      { label: "missing", ticket: null },
      { label: "resolved", ticket: { ...openTicket, status: "RESOLVED" } },
      { label: "closed", ticket: { ...openTicket, status: "CLOSED" } },
      { label: "merged", ticket: { ...openTicket, mergedIntoTicketId: "ticket-2" } },
    ])("does nothing when the ticket is $label", async ({ ticket }) => {
      findFirst.mockResolvedValue(ticket);

      await handleSlaJob(makeJob(name));

      expect(findFirst).toHaveBeenCalledTimes(1);
      expect(rightAction).not.toHaveBeenCalled();
      expect(otherAction).not.toHaveBeenCalled();
    });

    it("runs only the right action when the ticket is open", async () => {
      findFirst.mockResolvedValue(openTicket);

      await handleSlaJob(makeJob(name));

      expect(rightAction).toHaveBeenCalledTimes(1);
      expect(rightAction).toHaveBeenCalledWith(data);
      expect(otherAction).not.toHaveBeenCalled();
    });

    it("searches by both ticketId and organisationId", async () => {
      findFirst.mockResolvedValue(openTicket);

      await handleSlaJob(makeJob(name));

      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "ticket-1", organisationId: "org-1" },
        })
      );
    });
  });
});
