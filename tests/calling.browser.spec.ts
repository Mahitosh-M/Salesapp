import { test, expect } from "@playwright/test";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";
import { indiaDate, FIRST_CALL_DATE } from "../shared/calling";
let env: RulesTestEnvironment;
const ids: Record<string, string> = {};
test.beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-salesapp",
    firestore: {
      host: "127.0.0.1",
      port: 8085,
      rules: readFileSync("firestore.spark.rules", "utf8"),
    },
  });
  await env.clearFirestore();
  for (const name of ["admin", "caller", "other"]) {
    const response = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: name + "@calling.test",
          password: "CallingDemo2026!",
          returnSecureToken: true,
        }),
      },
    );
    let result = await response.json();
    if (!response.ok) {
      const r = await fetch(
        "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: name + "@calling.test",
            password: "CallingDemo2026!",
            returnSecureToken: true,
          }),
        },
      );
      result = await r.json();
    }
    if (!result.localId)
      throw new Error("Could not prepare local test account");
    ids[name] = result.localId;
  }
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const name of ["admin", "caller", "other"])
      await setDoc(doc(db, "users", ids[name]), {
        uid: ids[name],
        name: name === "admin" ? "Test Admin" : "Test Caller",
        email: name + "@calling.test",
        role: name === "admin" ? "Admin" : "Staff",
        active: true,
        branchId: "MASKI",
        callingBranchIds: name === "admin" ? ["MASKI", "SINDHANUR"] : ["MASKI"],
        updatedAt: new Date().toISOString(),
      });
    for (const [id, name, branch, date, amount] of [
      ["fixture-never", "Never Paid Customer", "MASKI", null, 200],
      ["fixture-old", "Old Payment Customer", "MASKI", "2026-01-01", 500],
      [
        "fixture-long",
        "Sri Sankatmochan Medicals and Wholesale Pharmaceutical Distributors",
        "MASKI",
        "2026-04-01",
        82500,
      ],
      [
        "fixture-foreign",
        "Other Branch Customer",
        "SINDHANUR",
        "2026-01-01",
        900,
      ],
    ] as const)
      await setDoc(doc(db, "callingCustomers", id), {
        customerId: id,
        name,
        phone: "9999999999",
        area: "Test town",
        branchId: branch,
        active: true,
        totalPending: Math.max(1000, amount),
        overdueAmount: amount,
        oldestDueDate: "2026-11-01",
        prioritySort: 1,
        critical: false,
        lastReceiptAt: null,
        promiseRecordedAt: null,
        lastPaymentDate: date,
        lastPaymentSort: date || FIRST_CALL_DATE,
        sourceAsOf: new Date().toISOString(),
        followUpStatus: id === "fixture-long" ? "UNREACHABLE" : "CALL",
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
    await setDoc(doc(db, "callingOrderFollowUps", "fixture-follow"), {
      customerId: "fixture-follow",
      name: "Existing Follow-up Customer",
      phone: "9999999999",
      area: "Test town",
      branchId: "MASKI",
      lastOrderDate: "2026-01-01",
      lastOrderSort: "2026-01-01",
      eligible: true,
      dismissed: false,
      dismissedBy: "",
      dismissedAt: null,
      legacyId: "fixture-legacy",
      legacyStatus: "PENDING",
      notes: "Existing follow-up note",
      dueDate: indiaDate(),
      sourceAsOf: new Date().toISOString(),
    });
    await setDoc(doc(db, "followUps", "fixture-legacy"), {
      customerId: "fixture-follow",
      status: "PENDING",
      notes: "Existing follow-up note",
    });
    await setDoc(doc(db, "callingOrderFollowUps", "fixture-generated"), {
      customerId: "fixture-generated",
      name: "Generated note customer",
      phone: "",
      area: "",
      branchId: "MASKI",
      lastOrderDate: null,
      lastOrderSort: FIRST_CALL_DATE,
      eligible: true,
      dismissed: false,
      dismissedBy: "",
      dismissedAt: null,
      legacyId: "auto10_never_fixture",
      legacyStatus: "PENDING",
      notes: "Automatically created follow-up",
      dueDate: "",
      sourceAsOf: new Date().toISOString(),
    });
    await setDoc(doc(db, "callingSyncState", "current"), {
      status: "SUCCESS",
      lastReadTime: new Date().toISOString(),
      fullCheckDay: indiaDate(),
      lastScheduledSlot: indiaDate() + "T12",
      error: "",
    });
  });
});
test.afterAll(async () => env.cleanup());
async function login(page: any, role = "caller") {
  await page.goto("/");
  await expect(page.getByRole("button", {name:"Admin",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Staff",exact:true})).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill(role + "@calling.test");
  await page.getByLabel("Password", { exact: true }).fill("CallingDemo2026!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Call now" })).toBeVisible();
}
test("Staff mobile: branch isolation, promise-only form and persistent follow-up removal", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sourceReads: string[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("cisapp-236ab") ||
      r.postData()?.includes("cisapp-236ab")
    )
      sourceReads.push(r.url());
  });
  await login(page);
  await expect(
    page.getByRole("heading", { name: "Other Branch Customer", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".calling-card h2").first()).toHaveText(
    "Never Paid Customer",
  );
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(0, 0, 0)",
    );
    const nav = page.getByRole("navigation", {
      name: "Main navigation",
      exact: true,
    });
    const box = await nav.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    expect(box!.height).toBeGreaterThanOrEqual(62);
    await page.screenshot({
      path: "artifacts/calling-mobile-" + width + ".png",
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/calling-mobile.png",
    fullPage: false,
  });
  await expect(
    page.getByRole("textbox", { name: "Search this page" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "All overdue", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("NO RECORD", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.locator(".calling-due-red").first()).toBeVisible();
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Your workspace" }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/calling-menu-mobile.png",
    fullPage: false,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open menu", exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Order follow-ups", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Order follow-ups", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Call now", exact: true })
    .click();
  const old = page.locator(".calling-card").filter({
    has: page.getByRole("heading", {
      name: "Old Payment Customer",
      exact: true,
    }),
  });
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await login(otherPage, "other");
  await old.getByRole("button", { name: "Log call" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("option", { name: "Paid", exact: true }),
  ).toHaveCount(0);
  await expect(dialog.getByLabel("Call outcome")).toHaveCount(0);
  await expect(dialog.getByText("Call again", { exact: true })).toHaveCount(0);
  await dialog.getByLabel("Response").selectOption("PROMISED");
  await dialog
    .getByLabel("Promise date")
    .fill(indiaDate(new Date(Date.now() + 86400000)));
  await dialog.getByLabel("Promised amount", { exact: false }).fill("275");
  await page.screenshot({
    path: "artifacts/calling-promise-mobile.png",
    fullPage: false,
  });
  await dialog
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Old Payment Customer", exact: true }),
  ).toHaveCount(0);
  await expect(
    otherPage.getByRole("heading", {
      name: "Old Payment Customer",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .locator(".calling-card")
    .filter({
      has: page.getByRole("heading", {
        name: "Never Paid Customer",
        exact: true,
      }),
    })
    .getByRole("button", { name: "Log call" })
    .click();
  await page.getByLabel("Response").selectOption("UNREACHABLE");
  await page
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Never Paid Customer", exact: true }),
  ).toHaveCount(0);
  await expect(
    otherPage.getByRole("heading", {
      name: "Never Paid Customer",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.getByRole("navigation", {name: "Main navigation", exact: true}).getByRole("button", {name: "Call again", exact: true}).click();
  const retry = page.locator(".calling-card").filter({has: page.getByRole("heading", {name: "Never Paid Customer", exact: true})});
  await expect(retry).toBeVisible();
  await retry.getByRole("button", {name: "Log call", exact: true}).click();
  await page.getByLabel("Response").selectOption("PROMISED");
  await page.getByLabel("Promise date").fill(indiaDate(new Date(Date.now() + 2 * 86400000)));
  await page.getByLabel("Promised amount", {exact: false}).fill("100");
  await page.getByRole("dialog").getByRole("button", {name: "Save", exact: true}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await otherContext.close();
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("button", { name: "Promised", exact: true })
    .click();
  await expect(page.getByText(/275.*promised/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Log call", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Never Paid Customer", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Check/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Follow-ups", exact: true }).click();
  await expect(page.getByText("Existing follow-up note")).toBeVisible();
  await expect(
    page.getByText("Automatically created follow-up", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Checked in CISapp", { exact: true }),
  ).toHaveCount(0);
  const followupCard = page.locator(".calling-card").filter({
    has: page.getByRole("heading", {
      name: "Existing Follow-up Customer",
      exact: true,
    }),
  });
  await expect(followupCard.getByText(/days ago/)).toBeVisible();
  await page.screenshot({
    path: "artifacts/calling-followups-mobile.png",
    fullPage: true,
  });
  await followupCard
    .getByRole("button", { name: "Log call", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", {name: "Unreachable", exact: true}).click();
  await expect(followupCard).toHaveCount(0);
  await page.getByRole("navigation", {name: "Main navigation", exact: true}).getByRole("button", {name: "Call again", exact: true}).click();
  await expect(followupCard).toBeVisible();
  await expect(followupCard.getByRole("link", {name: "Call Existing Follow-up Customer", exact: true})).toHaveAttribute("href", "tel:9999999999");
  await followupCard.getByRole("button", {name: "Log call", exact: true}).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove from follow-up", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Existing Follow-up Customer",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", {name:"Call now",exact:true})).toBeVisible();
  await page.getByRole("button", { name: "Follow-ups", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Existing Follow-up Customer",
      exact: true,
    }),
  ).toHaveCount(0);
  expect(sourceReads).toEqual([]);
  const logout = page
    .locator(".calling-header")
    .getByRole("button", { name: "Sign out", exact: true });
  await expect(logout).toHaveText("");
  await logout.click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await env.withSecurityRulesDisabled(async (c) => {
    expect(
      (await getDoc(doc(c.firestore(), "followUps", "fixture-legacy"))).data()
        ?.notes,
    ).toBe("Existing follow-up note");
  });
});
test("Admin desktop creates both-branch Staff without losing the Admin session", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, "admin");
  await expect(
    page.getByRole("combobox", { name: "Branch", exact: true }),
  ).toHaveValue("all");
  await expect(
    page.getByRole("heading", { name: "Other Branch Customer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Branch", exact: true })
    .selectOption("MASKI");
  await expect(
    page.getByRole("heading", { name: "Other Branch Customer", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("combobox", { name: "Branch", exact: true })
    .selectOption("all");
  await expect(
    page.getByRole("heading", { name: "Other Branch Customer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Staff & access", exact: true })
    .click();
  await page.getByRole("button", { name: "Add Staff", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: "SMPA", exact: true }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: "ASHOKA", exact: true }),
  ).toBeChecked();
  await dialog.getByLabel("Name", { exact: true }).fill("Both Branch Caller");
  await dialog
    .getByLabel("Email", { exact: true })
    .fill("both-" + Date.now() + "@calling.test");
  await dialog.getByLabel("Initial password").fill("CallingDemo2026!");
  await dialog.getByRole("checkbox", { name: "ASHOKA", exact: true }).check();
  await dialog
    .getByRole("button", { name: "Save access", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Both Branch Caller", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".calling-identity")).toContainText("Test Admin");
  await page.screenshot({
    path: "artifacts/calling-admin-desktop.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Install option supports browser prompts and fallback instructions", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Install app", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Install FollowUp", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("iPhone · Safari", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        (window as any).installPromptCount =
          ((window as any).installPromptCount || 0) + 1;
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "Install app", exact: true }).click();
  expect(await page.evaluate(() => (window as any).installPromptCount)).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(
    page.getByRole("button", { name: /Install app|App installed/ }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Install app|App installed/ }),
  ).toHaveCount(0);
});
test("Admin remains signed in after refresh and logout survives refresh", async ({
  page,
}) => {
  const sourceRequests: string[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("cisapp-236ab") ||
      r.postData()?.includes("cisapp-236ab")
    )
      sourceRequests.push(r.url());
  });
  await login(page, "admin");
  await expect(
    page.getByRole("combobox", { name: "Branch", exact: true }),
  ).toHaveValue("all");
  await page.reload();
  await expect(page.getByRole("combobox", {name:"Branch",exact:true})).toHaveValue("all");
  await page.locator(".calling-header").getByRole("button", {name:"Sign out",exact:true}).click();
  await page.reload();
  await expect(page.getByRole("button", {name:"Sign in",exact:true})).toBeVisible();
  expect(sourceRequests).toEqual([]);
});

test("Critical missed promises stay first and remain view only in Promised", async ({page}) => {
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(); const base=(await getDoc(doc(db,"callingCustomers","fixture-long"))).data()!;
  await setDoc(doc(db,"callingCustomers","fixture-critical"),{...base,customerId:"fixture-critical",name:"Critical customer",critical:true,prioritySort:0,followUpStatus:"PROMISED",promiseDate:"2026-01-01",promiseAmount:100,nextCallDate:FIRST_CALL_DATE});
 });
 await login(page,"caller");
 const first=page.locator("article.calling-card").first();
 await expect(first.getByRole("heading",{name:"Critical customer",exact:true})).toBeVisible();
 await expect(first.getByText("CRITICAL",{exact:true})).toBeVisible();
 await expect(first).toHaveClass(/calling-critical/);
 await first.getByRole("button",{name:"Log call",exact:true}).click();
 await expect(page.getByRole("combobox",{name:"Response"})).toHaveCount(0);
 await expect(page.getByLabel("Promise date",{exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"Cancel",exact:true}).click();
 await page.getByRole("button",{name:"Promised",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Critical customer",exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Log call",exact:true})).toHaveCount(0);
 await page.screenshot({path:"artifacts/calling-critical-mobile.png",fullPage:true});
});
