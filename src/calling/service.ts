import type { OrderFollowUp } from "../../shared/orderFollowUp";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  runTransaction,
  serverTimestamp,
  Timestamp,
  getDocs,
  setDoc,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { salesAuth, salesDb } from "../firebase";
import { salesAdminAuth, actor } from "../spark/db";
import {
  callingBranches,
  validatePromise,
  indiaDate,
  FIRST_CALL_DATE,
  type CallingCustomer,
} from "../../shared/calling";
import type { Profile } from "../../shared/schema";
export type CallTab = "pending" | "promised" | "again";
export function callQuery(
  profile: Profile,
  tab: CallTab,
  cursor?: QueryDocumentSnapshot,
  day = indiaDate(),
  branch = "all",
) {
  const permitted = callingBranches(profile);
  const branches =
    branch === "all" ? permitted : permitted.filter((b) => b === branch);
  if (!branches.length)
    throw new Error("No calling branch is enabled for this account.");
  const c: QueryConstraint[] = [
    where("active", "==", true),
    where("branchId", "in", branches),
  ];
  c.push(
    where("lastPaymentSort", ">=", FIRST_CALL_DATE),
    ...(tab === "pending" ? [where("nextCallDate", "<=", day)] : []),
  );
  if (tab === "promised") c.push(where("followUpStatus", "==", "PROMISED"));
  if (tab === "again") c.push(where("followUpStatus", "==", "UNREACHABLE"));
  c.push(
    orderBy("prioritySort", "asc"),
    orderBy("lastPaymentSort", "asc"),
    orderBy("overdueAmount", "desc"),
    orderBy("nextCallDate", "asc"),
  );
  c.push(
    orderBy("__name__"),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(25),
  );
  return query(collection(salesDb, "callingCustomers"), ...c);
}
export function listenCalls(
  profile: Profile,
  tab: CallTab,
  cursor: QueryDocumentSnapshot | undefined,
  day: string,
  branch: string,
  onData: (
    rows: CallingCustomer[],
    last: QueryDocumentSnapshot | undefined,
    more: boolean,
  ) => void,
  onError: (e: Error) => void,
) {
  return onSnapshot(
    callQuery(profile, tab, cursor, day, branch),
    (snap) =>
      onData(
        snap.docs.map((d) => ({ ...d.data(), id: d.id }) as CallingCustomer),
        snap.docs.at(-1),
        snap.size === 25,
      ),
    onError,
  );
}
export async function saveCall(
  id: string,
  status: "PROMISED" | "UNREACHABLE",
  promiseDate = "",
  promiseAmount = 0,
  notes = "",
  expectedRevision?: number,
) {
  const user = salesAuth.currentUser;
  if (!user) throw new Error("Sign in first.");
  if (notes.length > 1000)
    throw new Error("Keep notes within 1,000 characters.");
  const p = await actor(null);
  const ref = doc(salesDb, "callingCustomers", id);
  await runTransaction(salesDb, async (tx) => {
    const snap = await tx.get(ref);
    const row = snap.data();
    if (!row?.active)
      throw new Error(
        "This customer no longer needs an overdue call. Refresh the list.",
      );
    if (expectedRevision !== undefined && row.revision !== expectedRevision)
      throw new Error(
        "Another caller updated this customer. Refresh and review their response.",
      );
    if (row.critical) {
      tx.update(ref, {
        notes: notes.trim(),
        lastContactBy: user.uid,
        lastContactName: p.name,
        lastContactAt: serverTimestamp(),
        revision: row.revision + 1,
      });
      return;
    }
    if (status === "PROMISED")
      validatePromise(
        promiseDate,
        promiseAmount,
        Math.max(row.totalPending, row.promiseAmount),
      );
    tx.update(ref, {
      promiseRecordedAt: status === "PROMISED" ? serverTimestamp() : null,
      followUpStatus: status,
      promiseDate: status === "PROMISED" ? promiseDate : "",
      promiseAmount: status === "PROMISED" ? promiseAmount : 0,
      nextCallDate:
        status === "PROMISED" && promiseDate > indiaDate()
          ? promiseDate
          : indiaDate(new Date(Date.now() + 86400000)),
      promiseDueAt:
        status === "PROMISED"
          ? Timestamp.fromDate(new Date(promiseDate + "T00:00:00+05:30"))
          : null,
      lastContactBy: user.uid,
      lastContactName: p.name,
      lastContactAt: serverTimestamp(),
      notes: notes.trim(),
      revision: row.revision + 1,
    });
  });
}
export async function callingUsers() {
  const snap = await getDocs(
    query(collection(salesDb, "users"), orderBy("__name__"), limit(100)),
  );
  return snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as Profile);
}
export async function saveCallingUser(form: {
  uid?: string;
  name: string;
  email: string;
  password: string;
  role: "Admin" | "Staff";
  active: boolean;
  callingBranchIds: string[];
}) {
  await actor(null, true);
  if (
    !form.name.trim() ||
    form.name.length > 180 ||
    !/^\S+@\S+\.\S+$/.test(form.email) ||
    form.email.length > 254
  )
    throw new Error("Enter a name and valid email address.");
  if (
    !form.callingBranchIds.length ||
    form.callingBranchIds.some((b) => !["SINDHANUR", "MASKI"].includes(b))
  )
    throw new Error("Choose at least one branch.");
  if (
    form.uid === salesAuth.currentUser?.uid &&
    (!form.active || form.role !== "Admin")
  )
    throw new Error("Keep your own Admin access enabled.");
  if (!form.uid && form.password.length < (form.role === "Staff" ? 6 : 12))
    throw new Error(
      "Staff passwords need 6 characters; Admin passwords need 12.",
    );
  let uid = form.uid;
  if (!uid)
    uid = (
      await salesAdminAuth.createUser({
        email: form.email.trim(),
        password: form.password,
        displayName: form.name.trim(),
      })
    ).uid;
  await setDoc(
    doc(salesDb, "users", uid!),
    {
      uid,
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role,
      active: form.active,
      callingBranchIds: [...new Set(form.callingBranchIds)],
      branchId: form.callingBranchIds[0],
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
  return uid;
}

export function listenOrderFollowUps(
  profile: Profile,
  removed: boolean,
  cursor: QueryDocumentSnapshot | undefined,
  onData: (
    rows: OrderFollowUp[],
    last: QueryDocumentSnapshot | undefined,
    more: boolean,
  ) => void,
  onError: (e: Error) => void,
  retryOnly = false,
  branch = "all",
) {
  const allowed = callingBranches(profile);
  const branches = branch === "all" ? allowed : allowed.filter(value => value === branch);
  if (!branches.length) throw new Error("No calling branch is enabled.");
  const constraints: QueryConstraint[] = [
    where("branchId", "in", branches),
    where("dismissed", "==", removed),
  ];
  if (retryOnly) constraints.push(where("contactStatus", "==", "UNREACHABLE"));
  else if (!removed) constraints.push(where("eligible", "==", true));
  constraints.push(
    orderBy("lastOrderSort"),
    orderBy("__name__"),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(25),
  );
  return onSnapshot(
    query(collection(salesDb, "callingOrderFollowUps"), ...constraints),
    (snap) =>
      onData(
        snap.docs.map((d) => ({ ...d.data(), id: d.id }) as OrderFollowUp),
        snap.docs.at(-1),
        snap.size === 25,
      ),
    onError,
  );
}
export async function removeOrderFollowUp(id: string, restore = false) {
  const p = await actor(null, restore);
  const ref = doc(salesDb, "callingOrderFollowUps", id);
  await runTransaction(salesDb, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists())
      throw new Error("This follow-up is no longer available.");
    tx.update(ref, {
      dismissed: !restore,
      dismissedBy: restore ? "" : p.uid,
      dismissedAt: restore ? null : serverTimestamp(),
    });
  });
}

export async function markOrderUnreachable(id: string) {
  const p = await actor(null);
  const ref = doc(salesDb, "callingOrderFollowUps", id);
  await runTransaction(salesDb, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().dismissed) throw new Error("This follow-up is no longer available.");
    tx.update(ref, {
      eligible: false, contactStatus: "UNREACHABLE",
      nextCallDate: indiaDate(new Date(Date.now() + 86400000)),
      lastContactBy: p.uid, lastContactName: p.name, lastContactAt: serverTimestamp(),
    });
  });
}
