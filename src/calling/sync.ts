import { isTargetInvoice } from "../spark/cisapp/targetInvoice";
import { orderFollowUpProjection } from "../../shared/orderFollowUp";
import {
  collection,
  doc,
  getDocs,
  query,
  orderBy,
  limit,
  startAfter,
  runTransaction,
  writeBatch,
  serverTimestamp,
  Timestamp,
  where,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { salesDb } from "../firebase";
import { actor } from "../spark/db";
import {
  callingProjection,
  indiaDate,
  CALLING_BRANCHES,
  FIRST_CALL_DATE,
  scheduledSlot,
} from "../../shared/calling";
import { callingSource, type SourceRow } from "./source";
export async function allCallingRows(name: string) {
  const rows: Array<{ id: string; data: Record<string, any> }> = [];
  let cursor: QueryDocumentSnapshot | undefined;
  for (let page = 0; page < 1000; page++) {
    const snap = await getDocs(
      query(
        collection(salesDb, name),
        orderBy("__name__"),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(100),
      ),
    );
    rows.push(...snap.docs.map((d) => ({ id: d.id, data: d.data() })));
    if (snap.size < 100) return rows;
    cursor = snap.docs.at(-1);
  }
  throw new Error(
    "Calling sync exceeds the safe record limit; no partial totals were published.",
  );
}
export async function pendingCallingRequests() {
  const rows: QueryDocumentSnapshot[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  for (let page = 0; page < 1000; page++) {
    const snap = await getDocs(
      query(
        collection(salesDb, "callingCheckRequests"),
        where("status", "==", "PENDING"),
        orderBy("__name__"),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(100),
      ),
    );
    rows.push(...snap.docs);
    if (snap.size < 100) return rows;
    cursor = snap.docs.at(-1);
  }
  throw new Error(
    "Manual request limit reached. Unprocessed checks remain pending.",
  );
}
export async function syncCalling(
  token: string,
  source = callingSource(token),
) {
  await actor(null, true);
  const ref = doc(salesDb, "callingSyncState", "current");
  const runId = crypto.randomUUID();
  const previous = await runTransaction(salesDb, async (tx) => {
    const old = (await tx.get(ref)).data() || {};
    if (old.lockUntil?.toMillis() > Date.now())
      throw new Error("A source check is already running.");
    tx.set(ref, {
      ...old,
      status: "RUNNING",
      runId,
      lockUntil: Timestamp.fromMillis(Date.now() + 25 * 60_000),
      lastAttempt: serverTimestamp(),
      error: "",
    });
    return old;
  });
  try {
    await source.assertAdmin();
    // Each explicit/noon check reconciles deletes and legacy untimestamped edits too.
    let sourceRecords = 0;
    for (const name of ["customers", "invoices", "payments", "settings"]) {
      let cursor: SourceRow | null = null;
      for (let page = 0; page < 1000; page++) {
        const result = await source.page(name, null, null, cursor);
        sourceRecords += result.rows.length;
        const batch = writeBatch(salesDb);
        for (const row of result.rows)
          batch.set(doc(salesDb, "callingSource_" + name, row.id), {
            payload: row.data,
            seenRun: runId,
          });
        if (result.rows.length) await batch.commit();
        if (result.done) break;
        cursor = result.cursor;
        if (page === 999)
          throw new Error(
            "Source page limit reached. Existing call balances were retained.",
          );
      }
      const rows = await allCallingRows("callingSource_" + name);
      for (let i = 0; i < rows.length; i += 100) {
        const batch = writeBatch(salesDb);
        let changed = false;
        for (const row of rows.slice(i, i + 100)) {
          if (row.data.seenRun !== runId) {
            batch.delete(doc(salesDb, "callingSource_" + name, row.id));
            changed = true;
          }
        }
        if (changed) await batch.commit();
      }
    }
    const [customers, invoices, payments, settings] = await Promise.all(
      ["customers", "invoices", "payments", "settings"].map((n) =>
        allCallingRows("callingSource_" + n),
      ),
    );
    const config =
      settings.find((r) => r.data.payload.key === "erpSettings")?.data
        .payload || {};
    const invoiceMap = new Map<string, Record<string, any>[]>(),
      paymentMap = new Map<string, Record<string, any>[]>();
    for (const row of invoices) {
      const d = { ...row.data.payload, id: row.id };
      invoiceMap.set(d.customerId, [
        ...(invoiceMap.get(d.customerId) || []),
        d,
      ]);
    }
    for (const row of payments) {
      const d = row.data.payload;
      paymentMap.set(d.customerId, [
        ...(paymentMap.get(d.customerId) || []),
        d,
      ]);
    }
    const asOf = source.readTime;
    if (!asOf) throw new Error("Source snapshot time unavailable");
    // Validate the entire financial projection before changing the live call queue.
    const projected = customers
      .filter((r) => CALLING_BRANCHES.includes(r.data.payload.branchId))
      .map((row) => ({
        id: row.id,
        customer: row.data.payload,
        financial: callingProjection(
          row.data.payload,
          invoiceMap.get(row.id) || [],
          paymentMap.get(row.id) || [],
          config,
          indiaDate(new Date(asOf)),
        ),
      }));
    for (const row of projected) {
      const target = doc(salesDb, "callingCustomers", row.id);
      await runTransaction(salesDb, async (tx) => {
        const current = (await tx.get(target)).data();
        if (row.financial.totalPending <= 0) {
          if (current) tx.delete(target);
          return;
        }
        const defaults = {
          followUpStatus: "CALL",
          promiseDate: "",
          promiseAmount: 0,
          nextCallDate: FIRST_CALL_DATE,
          promiseDueAt: null,
          lastContactBy: "",
          lastContactName: "",
          lastContactAt: null,
          notes: "",
          revision: 0,
        };
        tx.set(target, {
          ...defaults,
          ...current,
          customerId: row.id,
          name: String(row.customer.name || "Unnamed customer").slice(0, 180),
          phone: String(row.customer.mobile || "").slice(0, 40),
          area: String(row.customer.area || "").slice(0, 180),
          branchId: row.customer.branchId,
          ...row.financial,
          active: row.financial.overdueAmount > 0,
          lastPaymentSort: row.financial.lastPaymentDate || FIRST_CALL_DATE,
          sourceAsOf: asOf,
        });
      });
    }
    const legacy = await allCallingRows("followUps");
    const legacyByCustomer = new Map<string, Record<string, any>[]>();
    for (const row of legacy) {
      const id = row.data.customerId;
      if (id)
        legacyByCustomer.set(id, [
          ...(legacyByCustomer.get(id) || []),
          { ...row.data, id: row.id },
        ]);
    }
    for (const row of customers) {
      const c = row.data.payload;
      if (!CALLING_BRANCHES.includes(c.branchId)) continue;
      const dates = (invoiceMap.get(row.id) || [])
        .filter(isTargetInvoice)
        .map((i) => i.date)
        .filter(
          (d) =>
            typeof d === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(d) &&
            d <= indiaDate(new Date(asOf)),
        )
        .sort();
      const projection = orderFollowUpProjection(
        dates.at(-1) || null,
        legacyByCustomer.get(row.id) || [],
        indiaDate(new Date(asOf)),
      );
      const target = doc(salesDb, "callingOrderFollowUps", row.id);
      await runTransaction(salesDb, async (tx) => {
        const current = (await tx.get(target)).data();
        tx.set(target, {
          dismissed: false,
          dismissedBy: "",
          dismissedAt: null,
          ...current,
          customerId: row.id,
          name: String(c.name || "Unnamed customer").slice(0, 180),
          phone: String(c.mobile || "").slice(0, 40),
          area: String(c.area || "").slice(0, 180),
          branchId: c.branchId,
          ...projection,
          sourceAsOf: asOf,
        });
      });
    }
    // Requests arriving after the source snapshot stay pending for the next check.
    const requests = await pendingCallingRequests();
    for (let i = 0; i < requests.length; i += 100) {
      const batch = writeBatch(salesDb);
      let changed = false;
      for (const request of requests.slice(i, i + 100))
        if (request.data().requestedAt?.toMillis() <= Date.parse(asOf)) {
          batch.update(request.ref, {
            status: "COMPLETE",
            processedAt: serverTimestamp(),
          });
          changed = true;
        }
      if (changed) await batch.commit();
    }
    const slot = scheduledSlot(new Date(asOf));
    await runTransaction(salesDb, async (tx) => {
      const state = (await tx.get(ref)).data();
      if (state?.runId !== runId) throw new Error("Source check lock changed");
      tx.set(ref, {
        ...state,
        status: "SUCCESS",
        callingSchemaVersion: 2,
        runId: null,
        lockUntil: null,
        lastReadTime: asOf,
        lastSuccessfulAt: serverTimestamp(),
        fullCheckDay: indiaDate(new Date(asOf)),
        lastScheduledSlot: slot || previous.lastScheduledSlot || "",
        sourceRecords,
        customerCount: projected.filter((r) => r.financial.overdueAmount > 0)
          .length,
        error: "",
      });
    });
    return { sourceRecords, customerCount: projected.length, asOf };
  } catch (error) {
    await runTransaction(salesDb, async (tx) => {
      const state = (await tx.get(ref)).data();
      if (state?.runId === runId)
        tx.update(ref, {
          status: "FAILED",
          runId: null,
          lockUntil: null,
          error: (error instanceof Error
            ? error.message
            : "Source check failed"
          ).slice(0, 500),
        });
    });
    throw error;
  }
}
