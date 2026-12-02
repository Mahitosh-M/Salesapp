import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, Timestamp, writeBatch } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { indiaDate, FIRST_CALL_DATE } from "../shared/calling";
const state = vi.hoisted(() => ({ db: null as any }));
vi.mock("../src/firebase", () => ({
  get salesDb() {
    return state.db;
  },
}));
vi.mock("../src/spark/db", () => ({
  actor: vi.fn(async () => ({ uid: "admin", role: "Admin" })),
}));
let env: RulesTestEnvironment;
const suite = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;
const source = (outstanding: number | undefined) => ({
  readTime: new Date().toISOString(),
  assertAdmin: async () => {},
  page: async (name: string) => ({
    done: true,
    cursor: null,
    rows:
      name === "customers"
        ? [
            {
              id: "c1",
              data: {
                name: "Existing customer",
                mobile: "9999999999",
                area: "Town",
                branchId: "MASKI",
                tier: "Tier 4",
                ...(outstanding === undefined
                  ? {}
                  : { totalOutstandingAmount: outstanding }),
              },
            },
          ]
        : name === "invoices"
          ? [
              {
                id: "i1",
                data: {
                  customerId: "c1",
                  date: "2026-01-01",
                  dueDate: "2026-01-01",
                  totalSales: 1000,
                },
              },
            ]
          : name === "payments"
            ? [
                {
                  id: "p1",
                  data: {
                    customerId: "c1",
                    invoiceId: "i1",
                    date: "2026-02-01",
                    amount: 100,
                    amountAppliedToInvoice: 100,
                  },
                },
              ]
            : [],
  }),
});
suite("Calling source synchronization without financial writes", () => {
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-salesapp",
      firestore: {
        host: "127.0.0.1",
        port: 8085,
        rules: readFileSync("firestore.spark.rules", "utf8"),
      },
    });
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users", "admin"), {
        uid: "admin",
        name: "Admin",
        role: "Admin",
        active: true,
      });
      await setDoc(doc(ctx.firestore(), "followUps", "legacy-c1"), {
        customerId: "c1",
        status: "PENDING",
        notes: "Ask for purchase order",
        dueDate: indiaDate(),
      });
    });
    state.db = env.authenticatedContext("admin").firestore();
  });
  afterAll(async () => env.cleanup());
  it("publishes current balances and last payment date while preserving existing follow-up notes", async () => {
    const { syncCalling } = await import("../src/calling/sync");
    await syncCalling("test", source(900) as any);
    const row = (await getDoc(doc(state.db, "callingCustomers", "c1"))).data()!;
    expect(row.overdueAmount).toBe(900);
    expect(row.lastPaymentDate).toBe("2026-02-01");
    const follow = (
      await getDoc(doc(state.db, "callingOrderFollowUps", "c1"))
    ).data()!;
    expect(follow.notes).toBe("Ask for purchase order");
    expect(follow.lastOrderDate).toBe("2026-01-01");
  });
  it("retains a promise reference after partial payment and does not resurrect dismissed follow-ups", async () => {
    const date = indiaDate(new Date(Date.now() + 86400000));
    await setDoc(
      doc(state.db, "callingCustomers", "c1"),
      {
        followUpStatus: "PROMISED",
        promiseDate: date,
        promiseAmount: 800,
        nextCallDate: date,
        promiseDueAt: Timestamp.fromDate(new Date(date + "T00:00:00+05:30")),
        lastContactBy: "caller",
        lastContactName: "Caller",
        lastContactAt: Timestamp.now(),
        revision: 1,
      },
      { merge: true },
    );
    await setDoc(
      doc(state.db, "callingOrderFollowUps", "c1"),
      { dismissed: true, dismissedBy: "caller", dismissedAt: Timestamp.now() },
      { merge: true },
    );
    const { syncCalling } = await import("../src/calling/sync");
    await syncCalling("test", source(100) as any);
    expect(
      (await getDoc(doc(state.db, "callingCustomers", "c1"))).data()
        ?.promiseAmount,
    ).toBe(800);
    expect(
      (await getDoc(doc(state.db, "callingOrderFollowUps", "c1"))).data()
        ?.dismissed,
    ).toBe(true);
  });
  it("does not remove a customer when the source balance is unknown", async () => {
    const { syncCalling } = await import("../src/calling/sync");
    await expect(syncCalling("test", source(undefined) as any)).rejects.toThrow(
      "unavailable",
    );
    expect(
      (await getDoc(doc(state.db, "callingCustomers", "c1"))).exists(),
    ).toBe(true);
  });
  it("removes the active calling record only after source-confirmed full payment", async () => {
    const { syncCalling } = await import("../src/calling/sync");
    await syncCalling("test", source(0) as any);
    expect(
      (await getDoc(doc(state.db, "callingCustomers", "c1"))).exists(),
    ).toBe(false);
    expect(
      (await getDoc(doc(state.db, "followUps", "legacy-c1"))).data()?.notes,
    ).toBe("Ask for purchase order");
  });
  it("coalesces more than one page of manual requests into one source check", async () => {
    const count = 105;
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const batch = writeBatch(db);
      for (let i = 0; i < count; i++)
        batch.set(doc(db, "callingCheckRequests", "caller-" + i), {
          requestedBy: "caller-" + i,
          requestedAt: Timestamp.fromMillis(Date.now() - 60000),
          status: "PENDING",
          processedAt: null,
        });
      await batch.commit();
    });
    const fixture = source(0);
    const page = vi.fn(fixture.page);
    const { syncCalling } = await import("../src/calling/sync");
    await syncCalling("test", { ...fixture, page } as any);
    expect(page).toHaveBeenCalledTimes(4);
    const { pendingCallingRequests } = await import("../src/calling/sync");
    expect(await pendingCallingRequests()).toHaveLength(0);
    expect(
      (await getDoc(doc(state.db, "callingCheckRequests", "caller-104"))).data()
        ?.status,
    ).toBe("COMPLETE");
  });
});
