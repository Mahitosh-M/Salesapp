import { describe, it, expect, vi } from "vitest";
import { callingSource } from "../src/calling/source";
describe("Calling read-only source boundary", () => {
  it("projects only necessary fields and pins all source pages to the first snapshot", async () => {
    const transport = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ readTime: "2026-12-02T06:30:00.000000Z" }],
    });
    const source = callingSource("x".repeat(40), transport as any);
    await source.page("customers", null, null, null);
    await source.page("payments", "updatedAt", "2026-12-01T00:00:00Z", null);
    const first = JSON.parse(transport.mock.calls[0][1].body),
      second = JSON.parse(transport.mock.calls[1][1].body);
    expect(first.structuredQuery.limit).toBe(100);
    expect(second.readTime).toBe("2026-12-02T06:30:00.000000Z");
    expect(second.structuredQuery.select.fields).toContainEqual({
      fieldPath: "date",
    });
    expect(
      transport.mock.calls.every(([url]) => url.endsWith(":runQuery")),
    ).toBe(true);
    expect(first.structuredQuery.select.fields).not.toContainEqual({
      fieldPath: "totalProfit",
    });
  });
  it("rejects unknown collections and failed responses without treating them as empty data", async () => {
    const source = callingSource(
      "x".repeat(40),
      vi.fn().mockResolvedValue({ ok: false, status: 403 }) as any,
    );
    await expect(source.page("users", null, null, null)).rejects.toThrow(
      "Invalid",
    );
    await expect(source.page("customers", null, null, null)).rejects.toThrow(
      "retained",
    );
  });
});
