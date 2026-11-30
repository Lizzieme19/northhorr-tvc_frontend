'use client';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import api from '@/lib/api';
import { requisitionsApi } from '@/lib/services';
import { RequisitionLines, RequesterField, requesterOf, requesterPayload, blankLine, KindBadge, withUnit } from '@/components/ProcurementItemParts';

// Purchase requisitions, the same for everyone who raises them: one form, one card, one process.
//   Draft  →  Awaiting approval  →  Approved (or Rejected)  →  RFQ  →  Order (LPO)  →  Received (GRN)
// Procurement raises them for any department or unit; a department head for their own department.

const STATUS: Record<string, [string, string]> = {
  DRAFT: ['Draft', 'bg-gray-100 text-gray-800'],
  PENDING_APPROVAL: ['Awaiting approval', 'bg-yellow-100 text-yellow-800'],
  APPROVED: ['Approved', 'bg-green-100 text-green-800'],
  REJECTED: ['Rejected', 'bg-red-100 text-red-800'],
  ORDERED: ['Ordered', 'bg-sky-100 text-sky-800'],
  COMPLETED: ['Completed', 'bg-stone/20 text-stone'],
  CANCELLED: ['Cancelled', 'bg-stone/20 text-stone'],
};
const words = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');
const kes = (n: any) => (n === null || n === undefined ? '—' : `KES ${Number(n).toLocaleString()}`);
const errOf = (e: any, fallback: string) => e?.response?.data?.error || fallback;

export type RequisitionLookups = { inventory: any[]; units: string[]; assetOptions: any };

// A saved requisition as the form holds it: every line, so none is lost when it is saved again
const formFrom = (r: any | null, categories: any[], unitNames: string[]) => {
  if (!r) return { priority: 'MEDIUM', justification: '', requester: '', new_unit: '', lines: [blankLine()] };
  const lines = (r.items || []).map((l: any) => ({
    key: l.id || Math.random().toString(36).slice(2),
    item_type: l.item_type || '',
    inventory_item_id: l.item_type === 'CONSUMABLE' ? (l.inventory_item_id || 'NEW') : '',
    item_name: l.item_name || '',
    unit_of_measure: l.unit_of_measure || '',
    asset_class: l.asset_class || '',
    service_category: l.service_category || '',
    asset_new: l.item_type === 'ASSET' && !categories.some((c: any) => c.asset_class === l.asset_class && c.name === (l.asset_category || l.item_name)),
    description: l.description || '',
    quantity: String(l.quantity ?? ''),
    unit_price: l.unit_price != null ? String(l.unit_price) : '',
    specifications: l.specifications || '',
  }));
  return { priority: r.priority || 'MEDIUM', justification: r.justification || '', requester: requesterOf(r, unitNames), new_unit: r.unit_name || '', lines: lines.length ? lines : [blankLine()] };
};

const itemsFrom = (lines: any[]) => lines.map(l => ({
  item_name: l.item_name,
  description: l.description,
  quantity: parseInt(l.quantity),
  unit_price: parseFloat(l.unit_price),
  specifications: l.specifications,
  item_type: l.item_type,
  unit_of_measure: l.item_type === 'CONSUMABLE' || l.item_type === 'SERVICE' ? (l.unit_of_measure || null) : null,
  service_category: l.item_type === 'SERVICE' ? (l.service_category || null) : null,
  inventory_item_id: l.item_type === 'CONSUMABLE' && l.inventory_item_id !== 'NEW' ? l.inventory_item_id : null,
  asset_class: l.item_type === 'ASSET' ? l.asset_class : null,
  asset_category: l.item_type === 'ASSET' ? l.item_name : null,
}));

// The one form. `department` fixes who is asking (a department head's own); otherwise a department or unit is chosen.
export function RequisitionDialog({ requisition, department, departments = [], unitNames = [], inventory, units, assetOptions, onClose, onSaved }: RequisitionLookups & {
  requisition: any | null; department?: { id: string; name: string } | null; departments?: any[]; unitNames?: string[]; onClose: () => void; onSaved: () => void;
}) {
  const [form, setForm] = useState<any>(() => formFrom(requisition, assetOptions?.categories || [], unitNames));
  const [saving, setSaving] = useState(false);
  const sendAfter = useRef(false);
  const set = (patch: any) => setForm((f: any) => ({ ...f, ...patch }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines: any[] = form.lines || [];
    if (!lines.length) { toast.error('Add at least one item'); return; }
    if (lines.some(l => !l.item_type)) { toast.error('Say whether each item is a consumable, an asset or a service'); return; }
    const who = department ? { department_id: department.id, unit_name: null } : requesterPayload(form);
    if (!who.department_id && !who.unit_name) { toast.error('Choose a department, or type the unit that needs the items'); return; }
    setSaving(true);
    const data = { ...who, priority: form.priority || 'MEDIUM', justification: form.justification, items: itemsFrom(lines) };
    try {
      const r = requisition ? await requisitionsApi.update(requisition.id, data) : await requisitionsApi.create(data);
      if (sendAfter.current) {
        try { await requisitionsApi.submit(r.data.id); toast.success(`${r.data.requisition_no} sent for approval`); }
        catch (err: any) { toast.error(`${r.data.requisition_no} is saved as a draft, but could not be sent: ${errOf(err, 'try again')}`); }
      } else toast.success(`${r.data.requisition_no} saved as a draft`);
      onSaved();
      onClose();
    } catch (err: any) { toast.error(errOf(err, 'Could not save the requisition')); }
    finally { setSaving(false); }
  };

  if (typeof document === 'undefined') return null;
  const box = 'w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm';
  const label = 'block text-sm font-semibold text-brand-dark mb-1.5';
  return createPortal(
    <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
      <form onSubmit={save} className="bg-white rounded-3xl w-full max-w-3xl shadow-2xl max-h-[94vh] flex flex-col">
        <h2 className="font-display text-xl text-brand-dark px-6 sm:px-8 pt-6 pb-3">{requisition ? `Edit ${requisition.requisition_no}` : 'New Purchase Requisition'}</h2>
        <div className="flex-1 overflow-y-auto space-y-4 px-6 sm:px-8 pb-4">
          {department ? (
            <div>
              <span className={label}>Department</span>
              <div className="w-full px-4 py-3 rounded-xl border border-stone/20 bg-stone/5 text-sm text-brand-dark flex items-center gap-2">
                <span className="font-medium">{department.name}</span><span className="text-xs text-stone ml-auto">Your department</span>
              </div>
            </div>
          ) : <RequesterField form={form} set={set} departments={departments} unitNames={unitNames} />}
          <RequisitionLines lines={form.lines || []} setLines={(lines) => set({ lines })} inventory={inventory} units={units} assetOptions={assetOptions} />
          <div>
            <label className={label}>Priority</label>
            <select value={form.priority} onChange={e => set({ priority: e.target.value })} className={box}>
              <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="URGENT">Urgent</option>
            </select>
          </div>
          <div>
            <label className={label}>Justification</label>
            <textarea value={form.justification} onChange={e => set({ justification: e.target.value })} rows={3} className={box} placeholder="Why these are needed" />
          </div>
        </div>
        <div className="flex flex-wrap gap-3 px-6 sm:px-8 py-4 border-t border-stone/10">
          <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition">Cancel</button>
          <button type="submit" disabled={saving} onClick={() => { sendAfter.current = false; }} className="ml-auto px-5 py-3 rounded-xl border border-brand/40 text-brand font-semibold hover:bg-brand/5 transition disabled:opacity-50">Save as draft</button>
          <button type="submit" disabled={saving} onClick={() => { sendAfter.current = true; }} className="px-5 py-3 rounded-xl bg-brand text-cream font-semibold hover:bg-brand-dark transition disabled:opacity-50">{saving ? 'Saving…' : 'Save and send for approval'}</button>
        </div>
      </form>
    </div>, document.body);
}

// The RFQs made from a requisition, their orders and what has arrived
function Progress({ r }: { r: any }) {
  if (!r.rfqs?.length) return r.status === 'APPROVED' ? <div className="mt-2 text-xs text-stone">Approved. Waiting for Procurement to ask suppliers for quotations.</div> : null;
  const tag = (text: string) => <span className="inline-block px-2 py-0.5 rounded-full bg-white border border-stone/15 text-brand-dark">{text}</span>;
  return (
    <div className="mt-2 space-y-1">
      {r.rfqs.map((q: any) => (
        <div key={q.id} className="text-xs text-stone flex flex-wrap items-center gap-1.5">
          {tag(`${q.rfq_no} · ${q.item_ids?.length || r.items?.length || 0} item${(q.item_ids?.length || r.items?.length || 0) === 1 ? '' : 's'} · ${words(q.status)}`)}
          {(q.lpos || []).map((o: any) => (
            <span key={o.id} className="flex flex-wrap items-center gap-1.5">→ {tag(`${o.lpo_no} · ${words(o.status)}`)}
              {(o.grns || []).map((g: any) => <span key={g.id} className="flex items-center gap-1.5">→ {tag(`${g.grn_no} · ${words(g.status)}`)}</span>)}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export function RequisitionCard({ r, actions }: { r: any; actions?: ReactNode }) {
  const [text, style] = STATUS[r.status] || [words(r.status), 'bg-stone/20 text-stone'];
  return (
    <div className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10">
      <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
        <div className="flex-1 min-w-0 w-full">
          <div className="font-semibold text-brand-dark">{r.requisition_no}</div>
          <div className="text-sm text-stone mt-0.5">{r.department?.name || r.unit_name} &bull; {r.items?.length || 0} item{r.items?.length !== 1 ? 's' : ''} &bull; {kes(r.total_amount)}</div>
          <div className="text-xs text-stone">{r.requester?.email ? `Requested by: ${r.requester.email}` : ''}{r.created_at ? ` · ${new Date(r.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}</div>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${style}`}>{text}</span>
            {r.priority && <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.priority === 'URGENT' || r.priority === 'HIGH' ? 'bg-red-100 text-red-800' : r.priority === 'MEDIUM' ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'}`}>{words(r.priority)}</span>}
          </div>
          {r.items?.length > 0 && (
            <div className="mt-3 bg-white rounded-lg border border-stone/10 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-stone/5"><tr><th className="px-3 py-2 text-left text-stone font-medium">Item</th><th className="px-3 py-2 text-right text-stone font-medium">Qty</th><th className="px-3 py-2 text-right text-stone font-medium">Unit Price</th><th className="px-3 py-2 text-right text-stone font-medium">Total</th></tr></thead>
                <tbody className="divide-y divide-stone/5">
                  {r.items.map((item: any) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-brand-dark">{item.item_name} <KindBadge type={item.item_type} />{item.service_category && <span className="text-stone font-normal"> · {item.service_category}</span>}{item.description && <span className="text-stone font-normal"> — {item.description}</span>}{item.specifications && <div className="text-stone font-normal">{item.specifications}</div>}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{withUnit(item.quantity, item.unit_of_measure)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{kes(item.unit_price)}</td>
                      <td className="px-3 py-2 text-right font-medium whitespace-nowrap">{kes(item.total_price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.justification && <div className="mt-2 text-xs text-stone italic">&ldquo;{r.justification}&rdquo;</div>}
          <Progress r={r} />
          {r.status === 'REJECTED' && r.rejection_reason && (
            <div className="mt-2 flex items-start gap-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <span className="text-red-500 text-sm mt-0.5">⚠</span>
              <div><div className="text-xs font-semibold text-red-700">Rejection Reason</div><div className="text-xs text-red-600 mt-0.5">{r.rejection_reason}</div></div>
            </div>
          )}
        </div>
        {actions && <div className="flex sm:flex-col gap-2 flex-shrink-0 flex-wrap">{actions}</div>}
      </div>
    </div>
  );
}

// What can be done with a draft: send it, change it, delete it
export function DraftActions({ r, onEdit, onChanged }: { r: any; onEdit: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  if (r.status !== 'DRAFT') return null;
  const send = async () => {
    setBusy(true);
    try { await requisitionsApi.submit(r.id); toast.success(`${r.requisition_no} sent for approval`); onChanged(); }
    catch (e: any) { toast.error(errOf(e, 'Could not send it')); }
    finally { setBusy(false); }
  };
  const remove = () => toast(`Delete ${r.requisition_no}? This cannot be undone.`, {
    action: { label: 'Delete', onClick: async () => { try { await requisitionsApi.delete(r.id); toast.success('Requisition deleted'); onChanged(); } catch (e: any) { toast.error(errOf(e, 'Could not delete it')); } } },
    cancel: { label: 'Cancel', onClick: () => { } },
  });
  return (
    <>
      <button disabled={busy} onClick={send} className="px-3 py-1 rounded-lg bg-brand text-cream text-sm font-semibold hover:bg-brand-dark transition disabled:opacity-50">Send for approval</button>
      <button onClick={onEdit} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">Edit</button>
      <button onClick={remove} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">Delete</button>
    </>
  );
}

// The department head's requisitions
export default function DepartmentRequisitions({ onCount }: { onCount?: (n: number) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [options, setOptions] = useState<any>(null);
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<{ requisition: any | null } | null>(null);

  const load = useCallback(() => requisitionsApi.getAll({ limit: 200 })
    .then(r => { const l = r.data?.requisitions || []; setList(l); onCount?.(l.length); })
    .catch((e: any) => { setList([]); toast.error(errOf(e, 'Could not load the requisitions')); }), []);
  const loadOptions = useCallback(() => api.get('/requisitions/options').then(r => setOptions(r.data)).catch((e: any) => toast.error(errOf(e, 'Could not load the form choices'))), []);
  useEffect(() => { load(); loadOptions(); }, [load, loadOptions]);

  const department = options?.department;
  const shown = (list || []).filter(r => !filter || r.status === filter);
  const count = (s: string) => (list || []).filter(r => r.status === s).length;

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
        <h3 className="font-display text-xl text-brand-dark">Purchase Requisitions{department ? ` · ${department.name}` : ''}</h3>
        <button disabled={!department} onClick={() => setEditing({ requisition: null })} className="px-4 py-2 rounded-lg bg-brand text-cream text-sm font-semibold hover:bg-brand-dark transition disabled:opacity-50">+ New requisition</button>
      </div>
      <p className="text-xs text-stone mb-4">Draft → Awaiting approval → Approved → quotations (RFQ) → order (LPO) → received (GRN). Procurement approves and buys; you can follow each step here.</p>
      {options && !department && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your account is not set as the head of a department, so you cannot raise a requisition yet. Ask the Admin to set it.</div>}
      {(list?.length || 0) > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {[['', `All (${list!.length})`], ...Object.entries(STATUS).filter(([s]) => count(s)).map(([s, [t]]) => [s, `${t} (${count(s)})`])].map(([s, t]) => (
            <button key={s} onClick={() => setFilter(s)} aria-pressed={filter === s} className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${filter === s ? 'bg-brand text-cream border-brand' : 'border-stone/25 text-stone hover:border-brand'}`}>{t}</button>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {list === null && <p className="text-stone text-center py-10">Loading…</p>}
        {list !== null && shown.length === 0 && <p className="text-stone text-center py-10">{list.length ? 'None with this status.' : 'No requisitions yet.'}</p>}
        {shown.map(r => <RequisitionCard key={r.id} r={r} actions={r.status === 'DRAFT' ? <DraftActions r={r} onEdit={() => setEditing({ requisition: r })} onChanged={load} /> : undefined} />)}
      </div>
      {editing && options && department && (
        <RequisitionDialog requisition={editing.requisition} department={department} inventory={options.inventory} units={options.units} assetOptions={options.asset_options}
          onClose={() => setEditing(null)} onSaved={() => { load(); loadOptions(); }} />
      )}
    </div>
  );
}
