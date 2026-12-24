import { exporterCsv } from "#collection/csv.ts";
import { aujourdhui } from "#core/dates.ts";
import { base } from "#db/client.ts";

export const dynamic = "force-dynamic";

export function GET() {
  return new Response(exporterCsv(base()), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="collection-${aujourdhui()}.csv"`,
    },
  });
}
