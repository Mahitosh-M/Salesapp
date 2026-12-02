import { describe, it, expect } from "vitest";
import { orderFollowUpProjection } from "../shared/orderFollowUp";
describe("Existing order follow-ups", () => {
  it("becomes eligible at ten days without an order", () => {
    expect(
      orderFollowUpProjection("2026-11-23", [], "2026-12-02").eligible,
    ).toBe(false);
    expect(
      orderFollowUpProjection("2026-11-22", [], "2026-12-02").eligible,
    ).toBe(true);
  });
  it("retains existing manual follow-up notes even for a recent order", () => {
    const row = orderFollowUpProjection(
      "2026-12-01",
      [
        {
          id: "old",
          status: "PENDING",
          notes: "Call purchasing manager",
          dueDate: "2026-12-04",
        },
      ],
      "2026-12-02",
    );
    expect(row.eligible).toBe(true);
    expect(row.notes).toBe("Call purchasing manager");
    expect(row.legacyId).toBe("old");
  });
  it("does not recreate an already-completed automatic cycle", () => {
    expect(
      orderFollowUpProjection(
        "2026-11-01",
        [{ id: "auto10_2026-11-01_hash", status: "COMPLETED" }],
        "2026-12-02",
      ).eligible,
    ).toBe(false);
  });
  it("considers customers with no recorded normal order after a complete source check", () =>
    expect(orderFollowUpProjection(null, [], "2026-12-02").eligible).toBe(
      true,
    ));
});
