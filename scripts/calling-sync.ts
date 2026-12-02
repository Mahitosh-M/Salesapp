import { readFirebaseConfig } from "../src/publicFirebaseConfig";
import { deleteApp, initializeApp } from "firebase/app";
import {
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { salesAuth } from "../src/firebase";
import { syncCalling } from "../src/calling/sync";
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error("Missing worker configuration: " + name);
  return value;
};
if (process.argv.includes("--check")) {
  console.log("Calling sync runner imports successfully.");
  process.exit(0);
}
const sourceApp = initializeApp(
  readFirebaseConfig(
    process.env.VITE_CISAPP_FIREBASE_CONFIG,
    "VITE_CISAPP_FIREBASE_CONFIG",
  ),
  "calling-worker",
);
const sourceAuth = getAuth(sourceApp);
try {
  await Promise.all([
    setPersistence(salesAuth, inMemoryPersistence),
    setPersistence(sourceAuth, inMemoryPersistence),
  ]);
  await signInWithEmailAndPassword(
    salesAuth,
    required("SALESAPP_SYNC_EMAIL"),
    required("SALESAPP_SYNC_PASSWORD"),
  );
  await signInWithEmailAndPassword(
    sourceAuth,
    required("CISAPP_SYNC_EMAIL"),
    required("CISAPP_SYNC_PASSWORD"),
  );
  const token = await sourceAuth.currentUser!.getIdToken();
  const result = await syncCalling(token);
  console.log(
    "Calling check completed: " +
      result.sourceRecords +
      " source records processed; " +
      result.customerCount +
      " customers checked.",
  );
} finally {
  await Promise.allSettled([signOut(salesAuth), signOut(sourceAuth)]);
  await deleteApp(sourceApp);
}
