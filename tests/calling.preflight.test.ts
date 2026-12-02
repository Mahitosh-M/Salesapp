import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
const code = readFileSync("scripts/calling-preflight.mjs", "utf8").replace(
  /^import .*$/gm,
  "",
);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
async function run(at: string, slot: string, requested = false) {
  const transport = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ idToken: "fake" }) })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        fields: { lastScheduledSlot: { stringValue: slot } },
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => (requested ? [{ document: {} }] : []),
    });
  const append = vi.fn();
  const FixedDate = class extends Date {
    constructor() {
      super(at);
    }
  };
  await new AsyncFunction(
    "fetch",
    "process",
    "appendFileSync",
    "Date",
    "console",
    code,
  )(
    transport,
    {
      env: {
        VITE_FIREBASE_CONFIG: JSON.stringify({
          projectId: "salesapp-aaa7b",
          apiKey: "fake",
        }),
        SALESAPP_SYNC_EMAIL: "test",
        SALESAPP_SYNC_PASSWORD: "fake",
        GITHUB_OUTPUT: "out",
      },
    },
    append,
    FixedDate,
    { log: () => {} },
  );
  return { transport, output: append.mock.calls[0][1] };
}
describe("Noon-only source schedule with manual queue", () => {
  it("does not request an automatic source check before noon", async () =>
    expect((await run("2026-12-02T06:29:00Z", "")).output).toBe(
      "needed=false\n",
    ));
  it("requests the noon check only until it has completed", async () => {
    expect((await run("2026-12-02T06:30:00Z", "")).output).toBe(
      "needed=true\n",
    );
    expect((await run("2026-12-02T10:30:00Z", "2026-12-02T12")).output).toBe(
      "needed=false\n",
    );
  });
  it("accepts a Staff request at any hour and reads only Salesapp during preflight", async () => {
    const result = await run("2026-12-01T22:30:00Z", "2026-12-01T12", true);
    expect(result.output).toBe("needed=true\n");
    expect(
      result.transport.mock.calls.some(([url]) => url.includes("cisapp-236ab")),
    ).toBe(false);
  });
});
