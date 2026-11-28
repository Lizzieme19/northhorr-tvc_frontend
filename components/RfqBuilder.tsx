'use client';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '@/lib/api';
import { toast } from 'sonner';
import { todayStr } from '@/components/PaymentDate';

// Make one or several RFQs from a requisition. Each line goes to the RFQ chosen for it (or is left out for now),
// and each RFQ has its own title and invited suppliers: bread to the baker, meat to the butcher.

type Group = { key: string; title: string; description: string; supplier_ids: string[] };
const newGroup = (): Group => ({ key: Math.random().toString(36).slice(2), title: '', description: '', supplier_ids: [] });
const MAX = 20;
const kes = (n: number) => `KES ${Math.round(n || 0).toLocaleString()}`;
const input = 'w-full px-3 py-2 rounded-xl border border-stone/25 bg-white text-sm focus:outline-none focus:border-brand';
const label = 'block text-[11px] font-semibold text-stone uppercase tracking-wide mb-1';

export default function RfqBuilder({ requisitions, rfqs, suppliers, initialRequisitionId = '', onClose, onCreated }: {
  requisitions: any[]; rfqs: any[]; suppliers: any[]; initialRequisitionId?: string; onClose: () => void; onCreated: () => void;
}) {
  const approved = requisitions.filter(r => r.status === 'APPROVED' || r.status === 'ORDERED');
  const invitees = suppliers.filter(s => s.is_approved);
  const plusDays = (n: number) => new Date(Date.now() + 3 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

  // lines already asked for on an earlier RFQ of this requisition: line id -> RFQ numbers
  const askedFor = (reqId: string) => {
    const map = new Map<string, string[]>();
    rfqs.filter(r => r.requisition_id === reqId && r.status !== 'CANCELLED').forEach(r => (r.items || r.requisition?.items || []).forEach((i: any) => map.set(i.id, [...(map.get(i.id) || []), r.rfq_no])));
    return map;
  };
  // to start with, everything not yet asked for goes on the first RFQ
  const startAssign = (reqId: string, first: string) => {
    const req = approved.find(r => r.id === reqId);
    const done = askedFor(reqId);
    return Object.fromEntries((req?.items || []).map((i: any) => [i.id, done.has(i.id) ? '' : first]));
  };

  const [groups, setGroups] = useState<Group[]>(() => [newGroup()]);
  const [reqId, setReqId] = useState(initialRequisitionId);
  const [assign, setAssign] = useState<Record<string, string>>(() => startAssign(initialRequisitionId, groups[0].key));
  const [opening, setOpening] = useState(todayStr());
  const [closing, setClosing] = useState(plusDays(7));
  const [saving, setSaving] = useState(false);

  const requisition = approved.find(r => r.id === reqId);
  const items: any[] = requisition?.items || [];
  const done = useMemo(() => askedFor(reqId), [reqId, rfqs]);
  const itemsOf = (key: string) => items.filter(i => assign[i.id] === key);
  const ready = groups.filter(g => itemsOf(g.key).length > 0);
  const left = items.filter(i => !assign[i.id] && !done.has(i.id));

  const pickRequisition = (id: string) => { const g = [newGroup()]; setGroups(g); setReqId(id); setAssign(startAssign(id, g[0].key)); };
  const update = (key: string, patch: Partial<Group>) => setGroups(gs => gs.map(g => (g.key === key ? { ...g, ...patch } : g)));
  const addGroup = () => setGroups(gs => (gs.length >= MAX ? gs : [...gs, newGroup()]));
  const removeGroup = (key: string) => {
    setGroups(gs => gs.filter(g => g.key !== key));
    setAssign(a => Object.fromEntries(Object.entries(a).map(([id, k]) => [id, k === key ? '' : k])));
  };
  const onePerItem = () => {
    const chosen = items.filter(i => assign[i.id] || !done.has(i.id)).slice(0, MAX);
    const gs = chosen.map(i => ({ ...newGroup(), title: i.item_name }));
    setGroups(gs.length ? gs : [newGroup()]);
    setAssign(Object.fromEntries(items.map(i => [i.id, gs[chosen.indexOf(i)]?.key || ''])));
  };
  const titleFor = (g: Group, n: number) => g.title.trim() || `${requisition?.requisition_no}${ready.length > 1 ? ` (${n + 1})` : ''}: ${itemsOf(g.key).slice(0, 3).map(i => i.item_name).join(', ')}${itemsOf(g.key).length > 3 ? '…' : ''}`;

  const create = async () => {
    if (!requisition) { toast.error('Choose the requisition'); return; }
    if (!ready.length) { toast.error('Put at least one item on an RFQ'); return; }
    setSaving(true);
    try {
      const r = await api.post('/rfqs/batch', {
        requisition_id: reqId, opening_date: opening, closing_date: closing,
        rfqs: ready.map((g, n) => ({ title: titleFor(g, n), description: g.description.trim() || undefined, item_ids: itemsOf(g.key).map(i => i.id), supplier_ids: g.supplier_ids })),
      });
      toast.success(`Created ${r.data.rfqs.length} RFQ${r.data.rfqs.length === 1 ? '' : 's'}: ${r.data.rfqs.map((x: any) => x.rfq_no).join(', ')}`);
      onCreated();
      onClose();
    } catch (e: any) { toast.error(e?.response?.data?.error || 'Could not create the RFQs'); }
    finally { setSaving(false); }
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl w-full max-w-5xl shadow-2xl max-h-[94vh] flex flex-col">
        <div className="px-6 pt-5 pb-4 border-b border-stone/10">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-brand-dark">Create RFQs from a requisition</h2>
              <p className="text-sm text-stone">Choose which RFQ each item goes on. Each RFQ is sent to its own suppliers.</p>
            </div>
            <button onClick={onClose} aria-label="Close" className="text-stone hover:text-brand-dark text-xl leading-none">×</button>
          </div>
          <div className="grid sm:grid-cols-4 gap-3 mt-3">
            <label className="block sm:col-span-2"><span className={label}>Requisition *</span>
              <select value={reqId} onChange={e => pickRequisition(e.target.value)} className={input}>
                <option value="">Select an approved requisition</option>
                {approved.map(r => <option key={r.id} value={r.id}>{r.requisition_no} · {r.department?.name || r.unit_name} · {r.items?.length || 0} items</option>)}
              </select>
            </label>
            <label className="block"><span className={label}>Opening date *</span><input type="date" value={opening} onChange={e => setOpening(e.target.value)} className={input} /></label>
            <label className="block"><span className={label}>Closing date *</span><input type="date" value={closing} min={opening} onChange={e => setClosing(e.target.value)} className={input} /></label>
          </div>
        </div>

        <div className="px-6 py-4 overflow-y-auto flex-1">
          {!requisition ? <p className="text-center text-sm text-stone py-10">{approved.length ? 'Choose a requisition to see its items.' : 'There is no approved requisition yet.'}</p> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="font-semibold text-brand-dark text-sm">Items</h3>
                <div className="flex gap-4">
                  <button onClick={addGroup} className="text-xs text-brand font-medium hover:underline">+ Add another RFQ</button>
                  {items.length > 1 && <button onClick={onePerItem} className="text-xs text-brand font-medium hover:underline">One RFQ for each item</button>}
                </div>
              </div>
              <div className="border border-stone/15 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-cream-deep text-stone text-[11px] uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Quantity</th><th className="px-3 py-2 text-right hidden sm:table-cell">Estimate</th><th className="px-3 py-2 text-left">Goes on</th></tr></thead>
                  <tbody className="divide-y divide-stone/10">
                    {items.map(i => (
                      <tr key={i.id} className={assign[i.id] ? '' : 'bg-stone/5'}>
                        <td className="px-3 py-1.5">
                          <span className="font-medium text-brand-dark">{i.item_name}</span>{i.description ? <span className="text-stone"> · {i.description}</span> : null}
                          {done.has(i.id) && <span className="ml-2 inline-block text-[11px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">already on {done.get(i.id)!.join(', ')}</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{i.quantity} {i.unit_of_measure || ''}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap hidden sm:table-cell">{kes(i.total_price ?? (i.unit_price || 0) * i.quantity)}</td>
                        <td className="px-3 py-1.5">
                          <select value={assign[i.id] || ''} onChange={e => { const v = e.target.value; if (v === 'new') { const g = newGroup(); setGroups(gs => [...gs, g]); setAssign(a => ({ ...a, [i.id]: g.key })); } else setAssign(a => ({ ...a, [i.id]: v })); }}
                            aria-label={`RFQ for ${i.item_name}`} className="px-2 py-1.5 rounded-lg border border-stone/25 bg-white text-sm focus:outline-none focus:border-brand min-w-[8rem]">
                            <option value="">Leave out</option>
                            {groups.map((g, n) => <option key={g.key} value={g.key}>RFQ {n + 1}</option>)}
                            {groups.length < MAX && <option value="new">New RFQ…</option>}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {left.length > 0 && <p className="text-xs text-amber-700 mt-1.5">{left.length} item{left.length === 1 ? ' is' : 's are'} not on any RFQ. You can make an RFQ for {left.length === 1 ? 'it' : 'them'} later.</p>}

              <div className="grid md:grid-cols-2 gap-4 mt-4">
                {groups.map((g, n) => {
                  const mine = itemsOf(g.key);
                  const position = ready.findIndex(x => x.key === g.key);
                  return (
                    <div key={g.key} className={`rounded-2xl border p-4 ${mine.length ? 'border-brand/30' : 'border-dashed border-stone/25'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="font-semibold text-brand-dark">RFQ {n + 1} <span className="text-xs font-normal text-stone">· {mine.length} item{mine.length === 1 ? '' : 's'}{mine.length ? ` · about ${kes(mine.reduce((s, i) => s + (i.total_price ?? (i.unit_price || 0) * i.quantity), 0))}` : ''}</span></h4>
                        {groups.length > 1 && <button onClick={() => removeGroup(g.key)} className="text-xs text-red-600 hover:underline">Remove</button>}
                      </div>
                      {!mine.length && <p className="text-xs text-stone mb-2">No items yet, so this RFQ will not be created.</p>}
                      <label className="block mb-2"><span className={label}>Title</span><input value={g.title} onChange={e => update(g.key, { title: e.target.value })} placeholder={mine.length ? titleFor(g, Math.max(0, position)) : 'Title'} className={input} /></label>
                      <label className="block mb-2"><span className={label}>Description (optional)</span><textarea value={g.description} onChange={e => update(g.key, { description: e.target.value })} rows={2} className={input} /></label>
                      <span className={label}>Invite suppliers{g.supplier_ids.length ? ` (${g.supplier_ids.length})` : ''}</span>
                      <div className="max-h-28 overflow-y-auto border border-stone/20 rounded-xl px-3 py-2 space-y-1">
                        {invitees.length === 0 && <p className="text-xs text-stone">No approved suppliers yet.</p>}
                        {invitees.map(s => (
                          <label key={s.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={g.supplier_ids.includes(s.id)} onChange={e => update(g.key, { supplier_ids: e.target.checked ? [...g.supplier_ids, s.id] : g.supplier_ids.filter(x => x !== s.id) })} />
                            {s.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-stone/10 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-stone/25 text-sm text-stone hover:bg-cream-deep">Cancel</button>
          <button onClick={create} disabled={saving || !ready.length || !opening || !closing || closing < opening} className="px-6 py-2.5 rounded-xl bg-brand text-cream text-sm font-semibold hover:bg-brand-dark disabled:opacity-50">
            {saving ? 'Creating…' : ready.length > 1 ? `Create ${ready.length} RFQs` : 'Create RFQ'}
          </button>
        </div>
      </div>
    </div>, document.body);
}
