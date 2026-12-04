import { beforeAll, afterAll, describe, it, expect } from "vitest";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  collection,
  where,
  orderBy,
  limit,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { readFileSync } from "node:fs";
import { indiaDate, FIRST_CALL_DATE } from "../shared/calling";
let env: RulesTestEnvironment;
const suite = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;
const record = (
  id: string,
  branchId = "MASKI",
  lastPaymentDate: string | null = "2026-11-01",
  overdueAmount = 500,
) => ({
  customerId: id,
  name: id,
  phone: "9999999999",
  area: "Area",
  branchId,
  active: true,
  totalPending: 1000,
  overdueAmount,
  lastPaymentDate,
  lastPaymentSort: lastPaymentDate || FIRST_CALL_DATE,
  sourceAsOf: new Date().toISOString(),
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
});
suite(
  "Calling rules: branches, financial immutability and promise-only outcomes",
  () => {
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
        const db = ctx.firestore();
        for (const [uid, role, branches, active] of [
          ["admin", "Admin", ["MASKI", "SINDHANUR"], true],
          ["a", "Staff", ["MASKI"], true],
          ["b", "Staff", ["SINDHANUR"], true],
          ["both", "Staff", ["MASKI", "SINDHANUR"], true],
          ["off", "Staff", ["MASKI"], false],
          ["manager", "Manager", ["MASKI"], true],
        ] as const)
          await setDoc(doc(db, "users", uid), {
            uid,
            name: uid,
            email: uid + "@test.local",
            role,
            callingBranchIds: branches,
            branchId: branches[0],
            active,
            updatedAt: new Date().toISOString(),
          });
        for (const id of ["a", "edit", "promise", "tamper", "expired", "grant"])
          await setDoc(doc(db, "callingCustomers", id), record(id));
        await setDoc(
          doc(db, "callingCustomers", "b"),
          record("b", "SINDHANUR"),
        );
        await setDoc(
          doc(db, "callingCustomers", "never"),
          record("never", "MASKI", null, 200),
        );
        await setDoc(
          doc(db, "callingCustomers", "high"),
          record("high", "MASKI", "2026-11-01", 900),
        );
        await setDoc(doc(db, "callingSource_payments", "secret"), {
          payload: { amount: 100 },
          seenRun: "x",
        });
      });
    });
    afterAll(async () => env.cleanup());
    it("permits only granted branches, including both-branch callers", async () => {
      const db = env.authenticatedContext("a").firestore();
      await assertSucceeds(getDoc(doc(db, "callingCustomers", "a")));
      await assertFails(getDoc(doc(db, "callingCustomers", "b")));
      await assertSucceeds(
        getDoc(
          doc(
            env.authenticatedContext("both").firestore(),
            "callingCustomers",
            "b",
          ),
        ),
      );
    });
    it.each(["off", "manager", "anonymous"])(
      "denies %s calling data",
      async (uid) => {
        const db =
          uid === "anonymous"
            ? env.unauthenticatedContext().firestore()
            : env.authenticatedContext(uid).firestore();
        await assertFails(getDoc(doc(db, "callingCustomers", "a")));
      },
    );
    it("supports the exact paginated global priority query", async () => {
      const db = env.authenticatedContext("a").firestore();
      const result = await assertSucceeds(
        getDocs(
          query(
            collection(db, "callingCustomers"),
            where("active", "==", true),
            where("branchId", "in", ["MASKI"]),
            where("lastPaymentSort", ">=", FIRST_CALL_DATE),
            where("nextCallDate", "<=", indiaDate()),
            orderBy("lastPaymentSort"),
            orderBy("overdueAmount", "desc"),
            orderBy("nextCallDate"),
            orderBy("__name__"),
            limit(25),
          ),
        ),
      );
      expect(result.docs[0].id).toBe("never");
      expect(result.docs[1].id).toBe("high");
      await assertFails(
        getDocs(query(collection(db, "callingCustomers"), limit(25))),
      );
      await assertFails(
        getDocs(
          query(
            collection(db, "callingCustomers"),
            where("active", "==", true),
            where("branchId", "in", ["MASKI", "SINDHANUR"]),
            limit(25),
          ),
        ),
      );
    });
    it("accepts attributed unreachable responses with a next-day hold", async () => {
      await assertSucceeds(
        updateDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingCustomers",
            "edit",
          ),
          {
            followUpStatus: "UNREACHABLE",
            promiseRecordedAt: null,
            nextCallDate: indiaDate(new Date(Date.now() + 86400000)),
            lastContactBy: "a",
            lastContactName: "a",
            lastContactAt: serverTimestamp(),
            revision: 1,
            notes: "Called once",
          },
        ),
      );
    });
    it("allows a dated promise and reference amount", async () => {
      const date = indiaDate(new Date(Date.now() + 86400000));
      await assertSucceeds(
        updateDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingCustomers",
            "promise",
          ),
          {
            followUpStatus: "PROMISED",
            promiseRecordedAt: serverTimestamp(),
            promiseDate: date,
            promiseAmount: 400,
            nextCallDate: date,
            promiseDueAt: Timestamp.fromDate(
              new Date(date + "T00:00:00+05:30"),
            ),
            lastContactBy: "a",
            lastContactName: "a",
            lastContactAt: serverTimestamp(),
            revision: 1,
          },
        ),
      );
    });
    it("keeps held promises view only and critical promises immutable for Staff", async () => {
      const db=env.authenticatedContext("a").firestore();
      await assertFails(updateDoc(doc(db,"callingCustomers","promise"),{notes:"Override held promise",revision:2,lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()}));
      await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"callingCustomers","critical"),{...record("critical"),critical:true,prioritySort:0,followUpStatus:"PROMISED",promiseDate:"2026-01-01",promiseAmount:400}));
      const ref=doc(db,"callingCustomers","critical");
      await assertSucceeds(updateDoc(ref,{notes:"Called about missed promise",revision:1,lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{critical:false,prioritySort:1,revision:2,lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()}));
      await assertFails(updateDoc(ref,{followUpStatus:"UNREACHABLE",promiseRecordedAt:null,promiseDate:"",promiseAmount:0,promiseDueAt:null,nextCallDate:indiaDate(new Date(Date.now()+86400000)),revision:2,lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()}));
    });
    it.each([
      { overdueAmount: 0 },
      { totalPending: 0 },
      { branchId: "SINDHANUR" },
      { name: "Spoofed" },
      { sourceAsOf: "forged" },
      { followUpStatus: "PAID" },
      { notes: "x".repeat(1001) },
      { revision: 99 },
      { lastContactBy: "b" },
    ])("denies source/state tampering %j", async (patch) => {
      await assertFails(
        updateDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingCustomers",
            "tamper",
          ),
          {
            lastContactBy: "a",
            lastContactName: "a",
            lastContactAt: serverTimestamp(),
            revision: 1,
            ...patch,
          },
        ),
      );
    });
    it("does not let Staff forge an indefinitely held promise", async () => {
      const date = indiaDate(new Date(Date.now() + 86400000));
      await assertFails(
        updateDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingCustomers",
            "tamper",
          ),
          {
            followUpStatus: "PROMISED",
            promiseRecordedAt: serverTimestamp(),
            promiseDate: "2039-01-01",
            promiseAmount: 400,
            nextCallDate: "2039-01-01",
            promiseDueAt: Timestamp.fromDate(
              new Date(date + "T00:00:00+05:30"),
            ),
            lastContactBy: "a",
            lastContactName: "a",
            lastContactAt: serverTimestamp(),
            revision: 1,
          },
        ),
      );
    });
    it("prevents Staff removal and self-granted branch access", async () => {
      const db = env.authenticatedContext("a").firestore();
      await assertFails(deleteDoc(doc(db, "callingCustomers", "a")));
      await assertFails(
        updateDoc(doc(db, "users", "a"), {
          callingBranchIds: ["MASKI", "SINDHANUR"],
        }),
      );
      await assertFails(
        setDoc(doc(db, "callingCustomers", "fake"), record("fake")),
      );
    });
    it("lets Admin grant both branches and immediately enforces the grant", async () => {
      await assertSucceeds(
        updateDoc(
          doc(env.authenticatedContext("admin").firestore(), "users", "a"),
          { callingBranchIds: ["MASKI", "SINDHANUR"] },
        ),
      );
      await assertSucceeds(
        getDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingCustomers",
            "b",
          ),
        ),
      );
      await updateDoc(
        doc(env.authenticatedContext("admin").firestore(), "users", "a"),
        { callingBranchIds: ["MASKI"] },
      );
    });
    it("keeps source mirrors private and lets Admin publish valid snapshots", async () => {
      await assertFails(
        getDoc(
          doc(
            env.authenticatedContext("a").firestore(),
            "callingSource_payments",
            "secret",
          ),
        ),
      );
      await assertSucceeds(
        setDoc(
          doc(
            env.authenticatedContext("admin").firestore(),
            "callingCustomers",
            "published",
          ),
          record("published"),
        ),
      );
    });
    it("rejects obsolete manual-check requests from Staff and Admin", async () => {
      for (const uid of ["a", "admin"])
        await assertFails(
          setDoc(
            doc(
              env.authenticatedContext(uid).firestore(),
              "callingCheckRequests",
              uid,
            ),
            {
              requestedBy: uid,
              requestedAt: serverTimestamp(),
              status: "PENDING",
              processedAt: null,
            },
          ),
        );
    });
    it("removes only a permitted order follow-up and keeps source facts immutable", async () => {
      const row = {
        customerId: "order",
        name: "Order customer",
        phone: "9999999999",
        area: "Area",
        branchId: "MASKI",
        lastOrderDate: "2026-11-01",
        lastOrderSort: "2026-11-01",
        eligible: true,
        dismissed: false,
        dismissedBy: "",
        dismissedAt: null,
        legacyId: "legacy",
        legacyStatus: "PENDING",
        notes: "Keep existing notes",
        dueDate: "",
        sourceAsOf: new Date().toISOString(),
      };
      const admin = env.authenticatedContext("admin").firestore(),
        staff = env.authenticatedContext("a").firestore();
      await assertSucceeds(
        setDoc(doc(admin, "callingOrderFollowUps", "order"), row),
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(staff, "callingOrderFollowUps"),
            where("branchId", "in", ["MASKI"]),
            where("dismissed", "==", false),
            where("eligible", "==", true),
            orderBy("lastOrderSort"),
            orderBy("__name__"),
            limit(25),
          ),
        ),
      );
      await assertFails(
        updateDoc(doc(staff, "callingOrderFollowUps", "order"), {
          lastOrderDate: "2026-12-02",
          lastOrderSort: "2026-12-02",
        }),
      );
      await assertFails(
        updateDoc(
          doc(
            env.authenticatedContext("b").firestore(),
            "callingOrderFollowUps",
            "order",
          ),
          { dismissed: true, dismissedBy: "b", dismissedAt: serverTimestamp() },
        ),
      );
      await assertSucceeds(
        updateDoc(doc(staff, "callingOrderFollowUps", "order"), {
          dismissed: true,
          dismissedBy: "a",
          dismissedAt: serverTimestamp(),
        }),
      );
      await assertFails(getDoc(doc(staff, "callingOrderFollowUps", "order")));
      await assertFails(
        updateDoc(doc(staff, "callingOrderFollowUps", "order"), {
          dismissed: false,
          dismissedBy: "",
          dismissedAt: null,
        }),
      );
      await assertSucceeds(
        updateDoc(doc(admin, "callingOrderFollowUps", "order"), {
          dismissed: false,
          dismissedBy: "",
          dismissedAt: null,
        }),
      );
      expect(
        (await getDoc(doc(admin, "callingCustomers", "a"))).data()
          ?.overdueAmount,
      ).toBe(500);
    });
    it("allows a same-day retry to become a promise without financial changes", async () => {
      const date=indiaDate(new Date(Date.now()+86400000));
      await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"callingCustomers","retry"),{...record("retry"),followUpStatus:"UNREACHABLE",nextCallDate:date}));
      const ref=doc(env.authenticatedContext("a").firestore(),"callingCustomers","retry");
      await assertSucceeds(updateDoc(ref,{followUpStatus:"PROMISED",promiseDate:date,promiseAmount:100,nextCallDate:date,promiseDueAt:Timestamp.fromDate(new Date(date+"T00:00:00+05:30")),promiseRecordedAt:serverTimestamp(),lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp(),revision:1}));
      await assertFails(updateDoc(ref,{promiseAmount:200,revision:2,lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()}));
    });
    it("limits order retry writes to the caller branch and next India day", async () => {
      const row={customerId:"retry-order",name:"Order retry",phone:"9999999999",area:"Area",branchId:"MASKI",lastOrderDate:null,lastOrderSort:FIRST_CALL_DATE,eligible:true,dismissed:false,dismissedBy:"",dismissedAt:null,legacyId:"",legacyStatus:"",notes:"",dueDate:"",sourceAsOf:new Date().toISOString()};
      await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),"callingOrderFollowUps","retry-order"),row));
      const patch={eligible:false,contactStatus:"UNREACHABLE",nextCallDate:indiaDate(new Date(Date.now()+86400000)),lastContactBy:"a",lastContactName:"a",lastContactAt:serverTimestamp()};
      const ref=doc(env.authenticatedContext("a").firestore(),"callingOrderFollowUps","retry-order");
      await assertFails(updateDoc(doc(env.authenticatedContext("b").firestore(),"callingOrderFollowUps","retry-order"),patch));
      await assertFails(updateDoc(ref,{...patch,nextCallDate:"2099-01-01"}));
      await assertFails(updateDoc(ref,{...patch,branchId:"SINDHANUR"}));
      await assertFails(updateDoc(ref,{...patch,lastOrderDate:"2026-01-01",lastOrderSort:"2026-01-01"}));
      await assertSucceeds(updateDoc(ref,patch));
      await assertSucceeds(getDocs(query(collection(env.authenticatedContext("a").firestore(),"callingOrderFollowUps"),where("branchId","in",["MASKI"]),where("dismissed","==",false),where("contactStatus","==","UNREACHABLE"),orderBy("lastOrderSort"),orderBy("__name__"),limit(25))));
      await assertFails(updateDoc(ref,{eligible:true}));
    });
    it("requires checked CISapp claims for server-linked Admin UIDs", async () => {
      const uid = "cisapp_" + "a".repeat(40);
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "users", uid), {
          uid,
          name: "Linked Admin",
          role: "Admin",
          active: true,
          branchId: "SINDHANUR",
          callingBranchIds: ["SINDHANUR", "MASKI"],
        });
      });
      await assertFails(
        getDoc(
          doc(
            env.authenticatedContext(uid).firestore(),
            "callingCustomers",
            "a",
          ),
        ),
      );
      await assertSucceeds(
        getDoc(
          doc(
            env
              .authenticatedContext(uid, {
                cisappAdminUid: "source",
                cisappAdminUntil: Date.now() + 3600000,
              })
              .firestore(),
            "callingCustomers",
            "a",
          ),
        ),
      );
    });
    it("expires linked Admin authority and prevents creating a second unlinked Admin", async () => {
      const claims = {
        cisappAdminUid: "source-admin",
        cisappAdminUntil: Date.now() + 3600000,
      };
      const linked = env.authenticatedContext("admin", claims).firestore();
      await assertSucceeds(getDoc(doc(linked, "callingCustomers", "a")));
      const expired = env
        .authenticatedContext("admin", {
          ...claims,
          cisappAdminUntil: Date.now() - 1000,
        })
        .firestore();
      await assertFails(getDoc(doc(expired, "callingCustomers", "a")));
      const bad = env
        .authenticatedContext("admin", {
          cisappAdminUid: "source-admin",
          cisappAdminUntil: "forever",
        })
        .firestore();
      await assertFails(getDoc(doc(bad, "callingCustomers", "a")));
      const profile = {
        uid: "new-caller",
        name: "New caller",
        email: "caller@example.test",
        role: "Staff",
        active: true,
        branchId: "SINDHANUR",
        callingBranchIds: ["SINDHANUR", "MASKI"],
        updatedAt: new Date().toISOString(),
      };
      await assertSucceeds(setDoc(doc(linked, "users", "new-caller"), profile));
      await assertFails(
        setDoc(doc(linked, "users", "rogue-admin"), {
          ...profile,
          uid: "rogue-admin",
          role: "Admin",
        }),
      );
      await assertFails(
        updateDoc(doc(linked, "users", "new-caller"), { role: "Admin" }),
      );
      await assertFails(
        updateDoc(doc(linked, "users", "admin"), { name: "Changed Admin" }),
      );
    });
  },
);
