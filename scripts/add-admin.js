// Add an email to the admin whitelist (config/admins). Use once to bootstrap the first admin;
// after that, manage admins from the /admin page.
//
//   node scripts/add-admin.js you@example.com              # production (needs `gcloud auth application-default login`)
//   node scripts/add-admin.js --emulator you@example.com   # local emulator
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const args = process.argv.slice(2);
const emulator = args.includes("--emulator");
const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: node scripts/add-admin.js [--emulator] <email>");
  process.exit(1);
}

if (emulator) {
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  initializeApp({ projectId: "gala-tracker" });
} else {
  delete process.env.FIRESTORE_EMULATOR_HOST;
  initializeApp({ credential: applicationDefault(), projectId: "gala-tracker" });
}

const db = getFirestore();
await db.doc("config/admins").set({ emails: FieldValue.arrayUnion(email) }, { merge: true });
const { emails } = (await db.doc("config/admins").get()).data();
console.log(`${emulator ? "[emulator] " : ""}config/admins now has ${emails.length} admin(s): ${emails.join(", ")}`);
process.exit(0);
