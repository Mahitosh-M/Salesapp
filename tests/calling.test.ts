import { describe, it, expect } from "vitest";
import {
  callingProjection,
  compareCalls,
  callState,
  validatePromise,
  callingBranches,
  scheduledSlot,
  paymentAge,
  FIRST_CALL_DATE,
} from "../shared/calling";
describe("Calling workflow", () => {
  it("matches CISapp Collections including opening balances, allocation and late charges", () => {
    const result = callingProjection(
      { totalOutstandingAmount: 1500, tier: "Tier 1" },
      [
        {
          id: "new",
          date: "2026-11-20",
          dueDate: "2026-12-03",
          totalSales: 1000,
          lateChargesTotal: 100,
        },
      ],
      [
        {
          invoiceId: "new",
          amount: 900,
          amountAppliedToInvoice: 200,
          cashDiscount: 100,
          date: "2026-11-29",
        },
      ],
      {},
      "2026-12-02",
    );
    expect(result).toEqual({
      totalPending: 1500,
      overdueAmount: 700,
      lastPaymentDate: "2026-11-29",
    });
  });
  it("treats an invoice due today as not yet overdue, matching CISapp", () => {
    expect(
      callingProjection(
        { totalOutstandingAmount: 500, tier: "Tier 4" },
        [
          {
            id: "i",
            date: "2026-12-02",
            dueDate: "2026-12-02",
            totalSales: 500,
          },
        ],
        [],
        {},
        "2026-12-02",
      ).overdueAmount,
    ).toBe(0);
  });
  it("uses tier credit days only when the saved due date is absent", () => {
    expect(
      callingProjection(
        { totalOutstandingAmount: 500, tier: "Tier 1" },
        [{ id: "i", date: "2026-11-25", totalSales: 500 }],
        [],
        { creditDays: { "Tier 1": 3 } },
        "2026-12-02",
      ).overdueAmount,
    ).toBe(500);
  });
  it("does not turn a missing source balance into a fully paid customer", () => {
    expect(() => callingProjection({}, [], [], {}, "2026-12-02")).toThrow(
      "unavailable",
    );
  });
  it("sorts never paid first, then oldest payment, then highest overdue", () => {
    const rows = [
      { name: "new", lastPaymentSort: "2026-11-20", overdueAmount: 9999 },
      { name: "small", lastPaymentSort: "2026-11-01", overdueAmount: 100 },
      { name: "large", lastPaymentSort: "2026-11-01", overdueAmount: 500 },
      { name: "never", lastPaymentSort: FIRST_CALL_DATE, overdueAmount: 10 },
    ];
    expect(rows.sort(compareCalls).map((r) => r.name)).toEqual([
      "never",
      "large",
      "small",
      "new",
    ]);
  });
  it("holds a promise until its date, then restores calling without deleting its amount", () => {
    const row = {
      followUpStatus: "PROMISED" as const,
      promiseDate: "2026-12-05",
      promiseAmount: 500,
    };
    expect(callState(row, "2026-12-04")).toBe("PROMISED");
    expect(callState(row, "2026-12-05")).toBe("CALL");
    expect(row.promiseAmount).toBe(500);
  });
  it("keeps unreachable customers eligible for calling", () =>
    expect(
      callState({ followUpStatus: "UNREACHABLE" as any, promiseDate: "" }),
    ).toBe("CALL"));
  it("validates real promise dates and reference amounts", () => {
    expect(() =>
      validatePromise("2026-12-03", 500, 1000, "2026-12-02"),
    ).not.toThrow();
    for (const [date, amount] of [
      ["2026-02-30", 100],
      ["2026-12-01", 100],
      ["2026-12-03", 0],
      ["2026-12-03", 1001],
      ["2026-12-03", 1.001],
    ] as const)
      expect(() => validatePromise(date, amount, 1000, "2026-12-02")).toThrow();
  });
  it("enables one/both branches and denies implicit Manager calling access", () => {
    expect(
      callingBranches({
        role: "Staff",
        callingBranchIds: ["MASKI", "SINDHANUR"],
      }),
    ).toEqual(["SINDHANUR", "MASKI"]);
    expect(callingBranches({ role: "Staff", branchId: "MASKI" })).toEqual([
      "MASKI",
    ]);
    expect(callingBranches({ role: "Manager", branchId: "MASKI" })).toEqual([]);
  });
  it("has one automatic noon IST slot, with no morning source check", () => {
    expect(scheduledSlot(new Date("2026-12-02T06:29:00Z"))).toBeNull();
    expect(scheduledSlot(new Date("2026-12-02T06:30:00Z"))).toBe(
      "2026-12-02T12",
    );
    expect(scheduledSlot(new Date("2026-12-02T15:00:00Z"))).toBe(
      "2026-12-02T12",
    );
  });
  it("counts payment age using business calendar dates", () => {
    expect(paymentAge("2026-11-30", "2026-12-02")).toBe(2);
    expect(paymentAge(null, "2026-12-02")).toBeNull();
  });
});
