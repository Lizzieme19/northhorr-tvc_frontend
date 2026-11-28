// Small fee displays shared by the Admin and Finance portals

const kes = (n: number) => `KES ${Math.round(n || 0).toLocaleString()}`;

// Under the "Outstanding" figure: what it is made of, when some students have paid more than they were billed
export function OwedBreakdown({ summary }: { summary: any }) {
  if (!summary || summary.totalOwed === undefined || !(summary.totalCredit > 0)) return null;
  return (
    <div className="text-[11px] text-stone mt-1 leading-snug">
      {(summary.studentsOwing || 0).toLocaleString()} student{summary.studentsOwing === 1 ? '' : 's'} owe {kes(summary.totalOwed)}, less {kes(summary.totalCredit)} overpaid by {(summary.studentsInCredit || 0).toLocaleString()}.
    </div>
  );
}

export const niceDay = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' });

// When the student was put in the term, and any note given then
export function AssignedNote({ balance }: { balance: any }) {
  if (!balance?.assigned_on && !balance?.assigned_note) return null;
  return (
    <div className="text-[11px] text-stone/90 mt-0.5 max-w-[16rem]">
      {balance.assigned_on && <>Allocated {niceDay(balance.assigned_on)}</>}
      {balance.assigned_note && <span className="block italic break-words">“{balance.assigned_note}”</span>}
    </div>
  );
}
