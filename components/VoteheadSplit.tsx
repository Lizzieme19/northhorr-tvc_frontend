'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '@/lib/api';
import { toast } from 'sonner';

// How a term fee is divided into voteheads (Tuition, Activity...), for each term and, where it differs, each kind of
// student. Allocate Funds uses it. Saving it never changes what anyone is billed.

type Kind = { id: string; name: string; term_fee: number; rows: { fee_type_id: string; amount: number }[] };
type Data = {
  term: { id: string; name: string; academic_year: string };
  kinds: Kind[];
  fee_types: { id: string; name: string; code: string; amount: number }[];
  copy_from: { term_id: string; term: string; academic_year: string; student_type_id: string; kind: string; total: number; rows: Kind['rows'] }[];
  other_terms: { id: string; name: string; academic_year: string; start_date: string; fees: Record<string, number>; has: string[] }[];
};

const kes = (n: number) => `KES ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const errOf = (e: any, fallback: string) => e?.response?.data?.error || fallback;
const toValues = (rows: Kind['rows']) => Object.fromEntries(rows.map(r => [r.fee_type_id, String(r.amount)]));

export default function VoteheadSplit({ term, initialTypeName, onClose, onSaved }: { term: { id: string; name: string; academic_year?: string }; initialTypeName?: string; onClose: () => void; onSaved?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [kindId, setKindId] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [also, setAlso] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async (keepKind?: string) => {
    try {
      const r = await api.get(`/terms/${term.id}/voteheads`);
      const d: Data = r.data;
      setData(d);
      const id = keepKind ?? d.kinds.find(k => k.name === initialTypeName)?.id ?? '';
      setKindId(id);
      setValues(toValues(d.kinds.find(k => k.id === id)?.rows || []));
      setAlso([]);
    } catch (e: any) { toast.error(errOf(e, 'Could not load the votehead split')); onClose(); }
  };
  useEffect(() => { load(); }, [term.id]);

  const kind = data?.kinds.find(k => k.id === kindId);
  const total = round2(Object.values(values).reduce((s, v) => s + (parseFloat(v) || 0), 0));
  const fee = kind?.term_fee || 0;
  const gap = round2(fee - total);
  const adds = Math.abs(gap) <= 1;
  const hasSaved = Boolean(kind?.rows.length);
  // other terms that charge this kind of student the same fee can take the same split
  const matching = (data?.other_terms || []).filter(t => Math.abs((t.fees[kindId] ?? 0) - total) <= 1 && total > 0);

  const choose = (id: string) => { setKindId(id); setValues(toValues(data?.kinds.find(k => k.id === id)?.rows || [])); setAlso([]); };

  const save = async (remove = false) => {
    setSaving(true);
    try {
      const rows = remove ? [] : Object.entries(values).filter(([, v]) => parseFloat(v) > 0).map(([fee_type_id, amount]) => ({ fee_type_id, amount: parseFloat(amount) }));
      const r = await api.put(`/terms/${term.id}/voteheads`, { student_type_id: kindId, rows, also_term_ids: also.filter(id => matching.some(t => t.id === id)) });
      const n = r.data.saved.length;
      toast.success(remove ? 'Split removed' : `Split saved for ${n} term${n === 1 ? '' : 's'}`);
      if (r.data.skipped?.length) toast.warning(`${r.data.skipped.length} term(s) were left alone because their fee is different`);
      await load(kindId);
      onSaved?.();
    } catch (e: any) { toast.error(errOf(e, 'Could not save the split')); }
    finally { setSaving(false); }
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[94vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b border-stone/10">
          <h3 className="font-display text-lg text-brand-dark">Votehead split: {term.name} {term.academic_year || ''}</h3>
          <p className="text-sm text-stone mt-1">How the term fee is divided. Used to allocate payments; it does not change anyone&apos;s bill. Leave out charges billed separately (exam, ID card and the like).</p>
          {data && data.kinds.length > 1 && (
            <label className="block mt-3">
              <span className="block text-[11px] font-semibold text-stone uppercase tracking-wide mb-1">For</span>
              <select value={kindId} onChange={e => choose(e.target.value)} className="w-full sm:w-96 px-3 py-2 rounded-xl border border-stone/25 bg-white text-sm focus:outline-none focus:border-brand">
                {data.kinds.map(k => <option key={k.id} value={k.id}>{k.name} · fee {kes(k.term_fee)}{k.rows.length ? ' · split saved' : k.id ? ' · uses the standard split' : ''}</option>)}
              </select>
            </label>
          )}
        </div>

        <div className="px-6 py-4 overflow-y-auto flex-1">
          {!data && <p className="text-center text-sm text-stone py-8">Loading…</p>}
          {data && (
            <>
              <div className="flex flex-wrap gap-3 mb-3 items-center">
                {data.copy_from.length > 0 && (
                  <select value="" aria-label="Copy a saved split" onChange={e => { const c = data.copy_from[Number(e.target.value)]; if (c) setValues(toValues(c.rows)); }} className="px-3 py-1.5 rounded-lg border border-stone/25 bg-white text-xs max-w-full">
                    <option value="">Copy a saved split…</option>
                    {data.copy_from.map((c, i) => <option key={i} value={i}>{c.term} {c.academic_year} · {c.kind} · {kes(c.total)}</option>)}
                  </select>
                )}
                <button onClick={() => setValues(toValues(data.fee_types.filter(f => f.amount > 0).map(f => ({ fee_type_id: f.id, amount: f.amount }))))} className="text-xs text-brand font-medium hover:underline">Fill from the fee types&apos; amounts</button>
                <button onClick={() => setValues({})} className="text-xs text-stone hover:underline">Clear</button>
              </div>

              <div className="border border-stone/15 rounded-xl divide-y divide-stone/10">
                {data.fee_types.map(f => (
                  <label key={f.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                    <span className="text-sm text-brand-dark">{f.name}</span>
                    <input type="number" min="0" step="0.01" value={values[f.id] || ''} onChange={e => setValues(v => ({ ...v, [f.id]: e.target.value }))} placeholder="—" className="w-36 px-3 py-1.5 rounded-lg border border-stone/25 text-sm text-right tabular-nums focus:outline-none focus:border-brand" />
                  </label>
                ))}
              </div>

              <div className={`mt-3 rounded-xl px-4 py-2.5 text-sm flex flex-wrap justify-between gap-2 ${adds && total > 0 ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
                <span>Voteheads add up to <strong className="tabular-nums">{kes(total)}</strong> · term fee <strong className="tabular-nums">{kes(fee)}</strong></span>
                <span>{adds && total > 0 ? 'Matches' : gap > 0 ? `${kes(gap)} still to place` : `${kes(-gap)} too much`}</span>
              </div>

              {adds && matching.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-semibold text-stone uppercase tracking-wider">Also save for other terms with this fee</p>
                    <button onClick={() => setAlso(also.length ? [] : matching.filter(t => !t.has.includes(kindId)).map(t => t.id))} className="text-xs text-brand hover:underline">{also.length ? 'Untick all' : 'Tick those without a split'}</button>
                  </div>
                  <div className="border border-stone/15 rounded-xl max-h-40 overflow-y-auto divide-y divide-stone/10">
                    {matching.map(t => (
                      <label key={t.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                        <input type="checkbox" checked={also.includes(t.id)} onChange={e => setAlso(a => (e.target.checked ? [...a, t.id] : a.filter(x => x !== t.id)))} />
                        <span className="text-brand-dark">{t.name} {t.academic_year}</span>
                        {t.has.includes(kindId) && <span className="text-[11px] text-amber-700">has a split; ticking replaces it</span>}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-stone/10 flex flex-wrap justify-end gap-2">
          {hasSaved && <button disabled={saving} onClick={() => save(true)} className="mr-auto px-3 py-2 rounded-xl text-sm text-red-600 hover:bg-red-50">Remove this split</button>}
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-stone/25 text-sm text-stone hover:bg-cream-deep">Close</button>
          <button disabled={saving || !adds || total <= 0} onClick={() => save(false)} className="px-5 py-2 rounded-xl bg-brand text-cream text-sm font-semibold hover:bg-brand-dark disabled:opacity-50">{saving ? 'Saving…' : also.length ? `Save for ${also.length + 1} terms` : 'Save split'}</button>
        </div>
      </div>
    </div>, document.body);
}
