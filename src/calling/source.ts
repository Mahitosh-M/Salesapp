import { decode, createCisappReader } from "../spark/cisapp/reader";
const ROOT =
  "https://firestore.googleapis.com/v1/projects/cisapp-236ab/databases/(default)/documents";
export const CALL_SOURCE_FIELDS: Record<string, string[]> = {
  customers: [
    "name",
    "mobile",
    "area",
    "branchId",
    "tier",
    "totalOutstandingAmount",
    "updatedAt",
    "financialSummaryUpdatedAt",
  ],
  invoices: [
    "customerId",
    "date",
    "dueDate",
    "totalSales",
    "lateChargesTotal",
    "invoiceType",
    "recordStatus",
    "status",
    "isOpeningBalance",
    "invoiceNumber",
    "updatedAt",
  ],
  payments: [
    "customerId",
    "invoiceId",
    "date",
    "amount",
    "amountAppliedToInvoice",
    "cashDiscount",
    "updatedAt",
  ],
  settings: ["key", "creditDays", "updatedAt"],
};
export type SourceRow = { id: string; data: Record<string, any> };
export function callingSource(token: string, transport: typeof fetch = fetch) {
  let readTime: string | undefined;
  return {
    assertAdmin: () => createCisappReader(token, transport).assertAdmin(),
    get readTime() {
      return readTime;
    },
    async page(
      name: string,
      field: string | null,
      since: string | null,
      cursor: SourceRow | null,
    ) {
      if (
        !CALL_SOURCE_FIELDS[name] ||
        (field && !["updatedAt", "financialSummaryUpdatedAt"].includes(field))
      )
        throw new Error("Invalid calling source query");
      const structuredQuery: Record<string, any> = {
        from: [{ collectionId: name }],
        select: {
          fields: CALL_SOURCE_FIELDS[name].map((fieldPath) => ({ fieldPath })),
        },
        orderBy: [
          ...(field
            ? [{ field: { fieldPath: field }, direction: "ASCENDING" }]
            : []),
          { field: { fieldPath: "__name__" }, direction: "ASCENDING" },
        ],
        limit: 100,
      };
      if (field && since)
        structuredQuery.where = {
          fieldFilter: {
            field: { fieldPath: field },
            op: "GREATER_THAN_OR_EQUAL",
            value: { stringValue: since },
          },
        };
      if (cursor)
        structuredQuery.startAt = {
          values: [
            ...(field ? [{ stringValue: cursor.data[field] }] : []),
            {
              referenceValue:
                ROOT.replace("https://firestore.googleapis.com/v1/", "") +
                "/" +
                name +
                "/" +
                cursor.id,
            },
          ],
          before: false,
        };
      const response = await transport(ROOT + ":runQuery", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          structuredQuery,
          ...(readTime ? { readTime } : {}),
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!response.ok)
        throw new Error(
          "CISapp check failed (" +
            response.status +
            "). Existing amounts were retained.",
        );
      const payload = await response.json();
      if (!Array.isArray(payload)) throw new Error("Invalid source response");
      const receivedTime = payload.find((r: any) => r.readTime)?.readTime;
      if (!readTime) {
        if (!receivedTime) throw new Error("Source snapshot time unavailable");
        readTime = receivedTime;
      }
      const rows: SourceRow[] = payload
        .filter((r: any) => r.document)
        .map((r: any) => ({
          id: r.document.name.split("/").pop(),
          data: Object.fromEntries(
            Object.entries(r.document.fields || {}).map(([k, v]) => [
              k,
              decode(v as any),
            ]),
          ),
        }));
      return { rows, done: rows.length < 100, cursor: rows.at(-1) || null };
    },
  };
}
