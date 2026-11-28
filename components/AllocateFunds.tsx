'use client';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '@/lib/api';
import { toast } from 'sonner';
import { termLabel } from '@/lib/terms';
import VoteheadSplit from '@/components/VoteheadSplit';

// Allocate the money received on a term to voteheads. What is due under each votehead comes from the server and
// depends on the term and the kind of student: the term fee split saved for that term, the student's own charges on
// that bill, and unpaid charges brought forward from earlier terms.

type Line = {
  fee_type: { id: string; name: string; code: string };
  term_fee_share: number; separate: number; billed: number; brought_forward: number; paid: number; paid_later: number; balance: number;
  brought_from: { term_id: string; term: string; academic_year: string; amount: number }[];
  status: 'PAID' | 'PARTIAL' | 'PENDING' | 'NOT_ON_BILL';
};
type Data = {
  totalPaid: number; totalAllocated: number; totalUnallocated: number;
  term_fee: number; student_type: { name: string } | null; split: { source: 'type' | 'standard'; total: number } | null;
  voteheads: Line[];
  unsplit: { amount: number; allocated: number; balance: number; fee_types: { id: string; name: string; code: string; paid: number }[] } | null;
  warnings: string[];
};

const kes = (n: number) => `KES ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const errOf = (e: any, fallback: string) => e?.response?.data?.error || fallback;
const CHIP: Record<string, [string, string]> = {
  PAID: ['Paid', 'bg-green-100 text-green-800'], PARTIAL: ['Part paid', 'bg-amber-100 text-amber-800'],
  PENDING: ['Not paid', 'bg-red-100 text-red-700'], NOT_ON_BILL: ['Not on this bill', 'bg-stone/15 text-stone'],
};

export default function AllocateFunds({ student, initialTermId, terms, onClose, onDone }: {
  student: any; initialTermId?: string; terms: any[]; onClose: () => void; onDone?: () => void;
}) {
  const [mine, setMine] = useState<any[] | null>(null); // the terms this student is billed for
  const [termId, setTermId] = useState(initialTermId || '');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [editSplit, setEditSplit] = useState(false);

  useEffect(() => {
    api.get(`/students/${student.id}/terms`).then(r => {
      const list = [...(r.data.terms || [])].map((a: any) => a.term).reverse(); // latest first
      setMine(list);
      setTermId(prev => (list.some((t: any) => t.id === prev) ? prev : list.find((t: any) => t.id === student.current_term_id)?.id || list[0]?.id || ''));
    }).catch(() => setMine(terms));
  }, [student.id]);

  const load = useCallback(async (id: string) => {
    if (!id) { setData(null); return; }
    setLoading(true);
    try {
      const r = await api.get(`/fees/students/${student.id}/terms/${id}/allocations`);
      setData(r.data); setInputs({});
    } catch (e: any) { toast.error(errOf(e, 'Could not load what is due on this term')); setData(null); }
    finally { setLoading(false); }
  }, [student.id]);
  useEffect(() => { if (mine) load(termId); }, [termId, mine, load]);

  const entered = (id: string) => parseFloat(inputs[id] || '') || 0;
  const total = round2(Object.keys(inputs).reduce((s, id) => s + entered(id), 0));
  const free = data?.totalUnallocated || 0;
  const poolEntered = round2((data?.unsplit?.fee_types || []).reduce((s, f) => s + entered(f.id), 0));
  // the most that can still go to a box: what is due there, and the money not yet put elsewhere
  const maxFor = (id: string, due: number) => round2(Math.max(0, Math.min(due, free - (total - entered(id)))));
  const problem = !data ? '' :
    total > free + 0.01 ? `That is ${kes(total - free)} more than the money not yet allocated.` :
      data.voteheads.some(l => entered(l.fee_type.id) > l.balance + 0.01) ? 'An amount is more than is due under that votehead.' :
        data.unsplit && poolEntered > data.unsplit.balance + 0.01 ? `Only ${kes(data.unsplit.balance)} of the term fee is left to allocate.` : '';

  // fill every box in the order shown until the money runs out
  const fillAll = () => {
    if (!data) return;
    let left = free;
    const next: Record<string, string> = {};
    for (const l of data.voteheads) { const x = round2(Math.min(l.balance, left)); if (x > 0) { next[l.fee_type.id] = String(x); left = round2(left - x); } }
    setInputs(next);
  };

  const save = async () => {
    const allocations = Object.keys(inputs).filter(id => entered(id) > 0).map(fee_type_id => ({ fee_type_id, amount: entered(fee_type_id) }));
    if (!allocations.length) { toast.warning('Enter at least one amount'); return; }
    setSaving(true);
    try {
      await api.post(`/fees/students/${student.id}/terms/${termId}/allocate`, { allocations, notes: notes || undefined });
      toast.success('Funds allocated');
      setNotes('');
      await load(termId);
      onDone?.();
    } catch (e: any) { toast.error(errOf(e, 'Could not allocate the funds')); }
    finally { setSaving(false); }
  };

  const box = (id: string, due: number, name: string) => (
    <div className="flex items-center gap-1.5">
      <input type="number" min="0" step="0.01" value={inputs[id] || ''} onChange={e => setInputs(p => ({ ...p, [id]: e.target.value }))} placeholder="0" aria-label={`Allocate to ${name}`}
        disabled={free <= 0} className={`w-28 px-2.5 py-1.5 rounded-lg border text-sm text-right tabular-nums focus:outline-none focus:border-brand disabled:bg-stone/5 ${entered(id) > due + 0.01 ? 'border-red-400' : 'border-stone/25'}`} />
      <button type="button" disabled={free <= 0 || maxFor(id, due) <= 0} onClick={() => setInputs(p => ({ ...p, [id]: String(maxFor(id, due)) }))}
        className="text-xs px-2 py-1.5 rounded-lg bg-brand/10 text-brand hover:bg-brand hover:text-white transition disabled:opacity-40 disabled:hover:bg-brand/10 disabled:hover:text-brand">Max</button>
    </div>
  );

  if (typeof document === 'undefined') return null;
  const name = `${student.application?.surname || ''} ${student.application?.other_names || ''}`.trim();
  const term = (mine || []).find((t: any) => t.id === termId) || terms.find((t: any) => t.id === termId);

  return createPortal(
    <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl w-full max-w-4xl shadow-2xl max-h-[94vh] flex flex-col">
        <div className="px-6 pt-5 pb-4 border-b border-stone/10">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-brand-dark">Allocate Funds</h2>
              <p className="text-sm text-stone">{student.admission_no}{name ? ` · ${name}` : ''}{data?.student_type ? ` · ${data.student_type.name}` : ''}</p>
            </div>
            <button onClick={onClose} aria-label="Close" className="text-stone hover:text-brand-dark text-xl leading-none">×</button>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="block flex-1 min-w-[16rem]">
              <span className="block text-[11px] font-semibold text-stone uppercase tracking-wide mb-1">Term</span>
              <select value={termId} onChange={e => setTermId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand text-sm">
                {!mine && <option value="">Loading…</option>}
                {mine && mine.length === 0 && <option value="">Not in any term yet</option>}
                {(mine || []).map((t: any) => <option key={t.id} value={t.id}>{termLabel(t)}</option>)}
              </select>
            </label>
            {data && (
              <div className="flex gap-2 text-center">
                <div className="bg-cream-deep rounded-xl px-4 py-1.5"><div className="text-[11px] text-stone">Received</div><div className="font-bold text-brand-dark text-sm tabular-nums">{kes(data.totalPaid)}</div></div>
                <div className="bg-green-50 rounded-xl px-4 py-1.5"><div className="text-[11px] text-stone">Allocated</div><div className="font-bold text-green-700 text-sm tabular-nums">{kes(data.totalAllocated)}</div></div>
                <div className="bg-amber-50 rounded-xl px-4 py-1.5"><div className="text-[11px] text-stone">Not allocated</div><div className="font-bold text-amber-700 text-sm tabular-nums">{kes(data.totalUnallocated)}</div></div>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 overflow-y-auto flex-1">
          {loading && <div className="text-center py-8 text-stone text-sm">Working out what is due…</div>}
          {data && !loading && (
            <>
              {data.warnings.map((w, i) => (
                <div key={i} className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{w}</div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs text-stone">
                  Term fee {kes(data.term_fee)}
                  {data.split ? ` · split: ${data.split.source === 'type' ? `${data.student_type?.name || 'this student type'}'s own for this term` : 'standard for this term'}` : ' · no split saved'}
                </p>
                <div className="flex gap-3">
                  <button onClick={() => setEditSplit(true)} className="text-xs text-brand font-medium hover:underline">{data.split ? 'Change this term’s split' : 'Set up this term’s split'}</button>
                  {free > 0 && data.voteheads.some(l => l.balance > 0) && <button onClick={fillAll} className="text-xs text-brand font-medium hover:underline">Fill in order</button>}
                </div>
              </div>

              {data.voteheads.length > 0 && (
                <div className="border border-stone/15 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-cream-deep text-stone text-[11px] uppercase tracking-wider">
                      <tr><th className="px-3 py-2 text-left">Votehead</th><th className="px-3 py-2 text-right">This term</th><th className="px-3 py-2 text-right">Brought fwd</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Due</th><th className="px-3 py-2 text-left">Allocate (KES)</th></tr>
                    </thead>
                    <tbody className="divide-y divide-stone/10">
                      {data.voteheads.map(l => (
                        <tr key={l.fee_type.id} className="align-top">
                          <td className="px-3 py-2">
                            <div className="font-medium text-brand-dark">{l.fee_type.name}</div>
                            <div className="text-[11px] text-stone">
                              <span className={`inline-block px-1.5 py-0.5 rounded-full mr-1 ${CHIP[l.status][1]}`}>{CHIP[l.status][0]}</span>
                              {l.separate > 0 && 'Separate charge on this bill. '}
                              {l.brought_from.map(s => `From ${s.term} ${s.academic_year}: ${kes(s.amount)}`).join('; ')}
                              {l.paid_later > 0 && ` ${kes(l.paid_later)} was paid on a later term.`}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{l.billed ? l.billed.toLocaleString() : '—'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{l.brought_forward ? l.brought_forward.toLocaleString() : '—'}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-green-700">{l.paid ? l.paid.toLocaleString() : '—'}</td>
                          <td className={`px-3 py-2 text-right tabular-nums font-semibold ${l.balance > 0 ? 'text-red-600' : 'text-stone'}`}>{l.balance.toLocaleString()}</td>
                          <td className="px-3 py-2">{l.balance > 0 ? box(l.fee_type.id, l.balance, l.fee_type.name) : <span className="text-xs text-stone">Nothing due</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {data.unsplit && (
                <div className="mt-4 border border-stone/15 rounded-xl">
                  <div className="px-3 py-2 bg-cream-deep rounded-t-xl text-sm text-brand-dark flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">Term fee, not divided into voteheads</span>
                    <span className="tabular-nums">{kes(data.unsplit.amount)} · allocated {kes(data.unsplit.allocated)} · <strong>left {kes(data.unsplit.balance)}</strong></span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-x-6 px-3 py-2">
                    {data.unsplit.fee_types.map(f => (
                      <div key={f.id} className="flex items-center justify-between gap-2 py-1">
                        <span className="text-sm text-brand-dark">{f.name}{f.paid > 0 && <span className="text-[11px] text-green-700"> · paid {f.paid.toLocaleString()}</span>}</span>
                        {data.unsplit!.balance > 0 && box(f.id, round2(data.unsplit!.balance - (poolEntered - entered(f.id))), f.name)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {free <= 0 && <div className="mt-3 bg-green-50 border border-green-200 rounded-xl px-4 py-2.5 text-xs text-green-800">{data.totalPaid > 0 ? 'All money received on this term has been allocated.' : 'No money has been received on this term.'}</div>}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-stone/10">
          {problem && <p className="text-xs text-red-600 mb-2">{problem}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Allocation note (optional)" aria-label="Allocation note" className="flex-1 min-w-[12rem] px-3 py-2.5 rounded-xl border border-stone/25 focus:outline-none focus:border-brand text-sm" />
            <span className="text-sm text-stone">Allocating <strong className="text-brand-dark tabular-nums">{kes(total)}</strong></span>
            <button onClick={save} disabled={saving || !data || free <= 0 || total <= 0 || Boolean(problem)} className="px-5 py-2.5 rounded-xl bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 transition disabled:opacity-50">{saving ? 'Saving…' : 'Save Allocation'}</button>
            <button onClick={onClose} className="px-4 py-2.5 rounded-xl border border-stone/25 text-brand font-semibold text-sm hover:bg-stone/5">Close</button>
          </div>
        </div>
      </div>
      {editSplit && term && <VoteheadSplit term={term} initialTypeName={data?.split?.source === 'type' ? data?.student_type?.name : undefined} onClose={() => setEditSplit(false)} onSaved={() => load(termId)} />}
    </div>, document.body);
}
