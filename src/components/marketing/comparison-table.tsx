import { Check, Minus, X } from "lucide-react";

type Cell = "yes" | "no" | "partial";
const ROWS: { label: string; direct: Cell; bank: Cell; us: Cell }[] = [
  { label: "Seller is paid only after the buyer accepts", direct: "no", bank: "yes", us: "yes" },
  { label: "Works between strangers in different countries", direct: "yes", bank: "partial", us: "yes" },
  { label: "Pay in crypto", direct: "yes", bank: "no", us: "yes" },
  { label: "A person reviews every payout", direct: "no", bank: "partial", us: "yes" },
  { label: "Disputes decided by a neutral party", direct: "no", bank: "yes", us: "yes" },
  { label: "No chargebacks after release", direct: "yes", bank: "no", us: "yes" },
  { label: "Live status both sides can see", direct: "no", bank: "partial", us: "yes" },
];

function Mark({ v }: { v: Cell }) {
  if (v === "yes") return <Check className="mx-auto size-5 text-emerald-600" aria-label="Yes" />;
  if (v === "no") return <X className="mx-auto size-5 text-navy-300" aria-label="No" />;
  return <Minus className="mx-auto size-5 text-amber-500" aria-label="Sometimes" />;
}

export function ComparisonTable() {
  return (
    <div className="overflow-x-auto rounded-2xl border bg-white">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">EscrowShield compared with sending crypto directly and traditional bank escrow</caption>
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="p-4 font-medium text-muted-foreground">
              &nbsp;
            </th>
            <th scope="col" className="p-4 text-center font-medium text-muted-foreground">Sending crypto directly</th>
            <th scope="col" className="p-4 text-center font-medium text-muted-foreground">Bank escrow</th>
            <th scope="col" className="bg-emerald-50 p-4 text-center font-heading font-semibold text-emerald-800">EscrowShield</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.label} className="border-b last:border-0">
              <th scope="row" className="p-4 text-left font-medium text-navy-900">{r.label}</th>
              <td className="p-4"><Mark v={r.direct} /></td>
              <td className="p-4"><Mark v={r.bank} /></td>
              <td className="bg-emerald-50/60 p-4"><Mark v={r.us} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
