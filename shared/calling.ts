export const CALLING_BRANCHES = ["SINDHANUR", "MASKI"] as const;
export type CallingBranch = (typeof CALLING_BRANCHES)[number];
export const BRANCH_LABEL: Record<CallingBranch, string> = {
  SINDHANUR: "SMPA",
  MASKI: "ASHOKA",
};
export const FIRST_CALL_DATE = "0001-01-01";
export type CallingStatus = "CALL" | "PROMISED" | "UNREACHABLE";
export type CallingCustomer = {
  id: string;
  customerId: string;
  name: string;
  phone: string;
  area: string;
  branchId: CallingBranch;
  active: boolean;
  totalPending: number;
  overdueAmount: number;
  lastPaymentDate: string | null;
  oldestDueDate?: string | null;
  critical?: boolean;
  prioritySort?: number;
  lastReceiptAt?: string | null;
  promiseRecordedAt?: any;
  lastPaymentSort: string;
  sourceAsOf: string;
  followUpStatus: CallingStatus;
  promiseDate: string;
  promiseAmount: number;
  nextCallDate: string;
  promiseDueAt: any;
  lastContactBy: string;
  lastContactName: string;
  lastContactAt: any;
  notes: string;
  revision: number;
};
export function indiaDate(at = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  return ["year", "month", "day"]
    .map((k) => p.find((x) => x.type === k)!.value)
    .join("-");
}
export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function paymentAge(date: string | null, asOf = indiaDate()) {
  return date && validDay(date)
    ? Math.max(
        0,
        Math.floor(
          (Date.parse(asOf + "T00:00:00Z") - Date.parse(date + "T00:00:00Z")) /
            86400000,
        ),
      )
    : null;
}
export function callingBranches(p: {
  role: string;
  callingBranchIds?: unknown;
  branchId?: string;
}): CallingBranch[] {
  if (p.role === "Admin") return [...CALLING_BRANCHES];
  if (p.role !== "Staff") return [];
  const values = Array.isArray(p.callingBranchIds)
    ? p.callingBranchIds
    : [p.branchId];
  return CALLING_BRANCHES.filter((b) => values.includes(b));
}
export function callState(
  row: Pick<CallingCustomer, "followUpStatus" | "promiseDate">,
  asOf = indiaDate(),
) {
  if (row.followUpStatus === "PROMISED")
    return row.promiseDate > asOf ? "PROMISED" : "CALL";
  return "CALL";
}
export function compareCalls(
  a: Pick<CallingCustomer, "lastPaymentSort" | "overdueAmount" | "name">,
  b: Pick<CallingCustomer, "lastPaymentSort" | "overdueAmount" | "name">,
) {
  return (
    a.lastPaymentSort.localeCompare(b.lastPaymentSort) ||
    b.overdueAmount - a.overdueAmount ||
    a.name.localeCompare(b.name)
  );
}
export function validatePromise(
  date: string,
  amount: number,
  pending: number,
  asOf = indiaDate(),
) {
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > pending ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001
  )
    throw new Error(
      "Enter a promised amount up to the pending balance (maximum two decimal places).",
    );
  if (!validDay(date) || date < asOf)
    throw new Error("Choose today or a future promise date.");
  if (
    Date.parse(date + "T00:00:00Z") - Date.parse(asOf + "T00:00:00Z") >
    365 * 86400000
  )
    throw new Error("Choose a promise date within one year.");
}

const rupees = (n: number) => Math.round(Math.max(0, n) * 100) / 100;
// Mirrors CISapp Collections: customer total less unpaid invoices whose due date
// is today or later. Includes opening-balance debt and posted late charges.
export function callingProjection(
  customer: Record<string, any>,
  invoices: Record<string, any>[],
  payments: Record<string, any>[],
  settings: Record<string, any>,
  asOf: string,
) {
  if (
    typeof customer.totalOutstandingAmount !== "number" ||
    !Number.isFinite(customer.totalOutstandingAmount)
  )
    throw new Error(
      "Source customer balance is unavailable. Previous amounts were retained.",
    );
  const paid = new Map<string, number>();
  for (const p of payments) {
    const effect =
      Math.max(0, Number(p.amountAppliedToInvoice ?? p.amount) || 0) +
      Math.max(0, Number(p.cashDiscount) || 0);
    paid.set(p.invoiceId, (paid.get(p.invoiceId) || 0) + effect);
  }
  let notDue = 0;
  for (const inv of invoices) {
    let due = typeof inv.dueDate === "string" ? inv.dueDate.trim() : "";
    if (!due) {
      if (!validDay(inv.date))
        throw new Error(
          "Source invoice date is invalid. Previous amounts were retained.",
        );
      const defaults: Record<string, number> = {
        "Tier 1": 15,
        "Tier 2": 10,
        "Tier 3": 0,
        "Tier 4": 0,
      };
      const days = Number(
        settings.creditDays?.[customer.tier] ?? defaults[customer.tier] ?? 0,
      );
      const value = new Date(inv.date + "T00:00:00Z");
      value.setUTCDate(value.getUTCDate() + days);
      due = value.toISOString().slice(0, 10);
    }
    if (
      !validDay(due) ||
      !Number.isFinite(inv.totalSales) ||
      !Number.isFinite(inv.lateChargesTotal ?? 0)
    )
      throw new Error(
        "Source invoice terms are invalid. Previous amounts were retained.",
      );
    if (due >= asOf)
      notDue += Math.max(
        0,
        inv.totalSales + (inv.lateChargesTotal || 0) - (paid.get(inv.id) || 0),
      );
  }
  const dates = payments
    .map((p) => p.date)
    .filter(validDay)
    .sort();
  return {
    totalPending: rupees(customer.totalOutstandingAmount),
    overdueAmount: rupees(customer.totalOutstandingAmount - notDue),
    lastPaymentDate: dates.at(-1) || null,
  };
}
export function scheduledSlot(at = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const hour = Number(p.find((x) => x.type === "hour")!.value);
  const slot = [12].filter((h) => h <= hour).at(-1);
  return slot === undefined
    ? null
    : indiaDate(at) + "T" + String(slot).padStart(2, "0");
}
