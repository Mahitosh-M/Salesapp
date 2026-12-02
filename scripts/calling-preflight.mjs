// Dependency-free queue check. Reads Salesapp only; never contacts CISapp.
import { appendFileSync } from "node:fs";
const required = (n) => {
  const v = process.env[n];
  if (!v) throw new Error("Missing sync configuration: " + n);
  return v;
};
const config = JSON.parse(required("VITE_FIREBASE_CONFIG"));
if (config.projectId !== "salesapp-aaa7b")
  throw new Error("Wrong Salesapp project");
const login = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(config.apiKey), {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: required("SALESAPP_SYNC_EMAIL"), password: required("SALESAPP_SYNC_PASSWORD"), returnSecureToken: true }),
  signal: AbortSignal.timeout(25000),
});
if (!login.ok) throw new Error("Salesapp worker authentication failed");
const { idToken } = await login.json();
const root =
  "https://firestore.googleapis.com/v1/projects/salesapp-aaa7b/databases/(default)/documents";
const headers = {
  Authorization: "Bearer " + idToken,
  "Content-Type": "application/json",
};
const stateResponse = await fetch(root + "/callingSyncState/current", {
  headers,
  signal: AbortSignal.timeout(25000),
});
if (!stateResponse.ok && stateResponse.status !== 404)
  throw new Error("Salesapp sync-state check failed");
const fields = stateResponse.ok
  ? (await stateResponse.json()).fields || {}
  : {};
const now = new Date();
const local = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
}).formatToParts(now);
const part = (k) => local.find((p) => p.type === k).value;
const day = part("year") + "-" + part("month") + "-" + part("day");
const slot = Number(part("hour")) >= 12 ? day + "T12" : null;
const due = !!slot && (fields.lastScheduledSlot?.stringValue || "") < slot;
const response = await fetch(root + ":runQuery", {
  method: "POST",
  headers,
  body: JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: "callingCheckRequests" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "status" },
          op: "EQUAL",
          value: { stringValue: "PENDING" },
        },
      },
      limit: 1,
    },
  }),
  signal: AbortSignal.timeout(25000),
});
if (!response.ok) throw new Error("Salesapp manual-request check failed");
const requested = (await response.json()).some((r) => r.document);
const locked =
  fields.status?.stringValue === "RUNNING" &&
  Date.parse(fields.lockUntil?.timestampValue || "") > Date.now();
const needed =
  !locked && (due || requested || process.env.FORCE_CHECK === "true");
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, "needed=" + needed + "\n");
console.log(
  needed
    ? "CISapp check needed: scheduled or requested."
    : "No CISapp read needed.",
);
