'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import RfqBuilder from '@/components/RfqBuilder';
import { suppliersApi, requisitionsApi, rfqsApi, lposApi, grnsApi, inventoryApi, departmentsApi, invoicesApi, assetsApi } from '@/lib/services';
import AssetRegister from '@/components/AssetRegister';
import { GrnLinesDialog, KindBadge, UnitInput, withUnit, RequesterField, RequisitionLines, requesterOf, requesterPayload, blankLine } from '@/components/ProcurementItemParts';
import ChangePassword from '@/components/ChangePassword';
import { toast } from 'sonner';
import ReportCenter from '@/components/ReportCenter';
import PortalShell, { usePortalSection, NavGroup } from '@/components/PortalShell';

type TabKey = 'suppliers' | 'requisitions' | 'rfqs' | 'lpos' | 'grns' | 'assets' | 'inventory' | 'invoices' | 'reports';
const TAB_KEYS: readonly TabKey[] = ['reports', 'suppliers', 'requisitions', 'rfqs', 'lpos', 'grns', 'assets', 'inventory', 'invoices'];

export default function ProcurementDashboard() {
  const { user, logout, loading } = useAuth();
  const router = useRouter();
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [tab, setTab] = usePortalSection<TabKey>(TAB_KEYS, 'suppliers');
  const [assetCount, setAssetCount] = useState<number | null>(null);
  const [toTagCount, setToTagCount] = useState(0);
  const [units, setUnits] = useState<string[]>([]);
  const [unitNames, setUnitNames] = useState<string[]>([]);
  const [assetOptions, setAssetOptions] = useState<any>(null);
  const [grnLines, setGrnLines] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [requisitions, setRequisitions] = useState<any[]>([]);
  const [rfqs, setRfqs] = useState<any[]>([]);
  const [lpos, setLpos] = useState<any[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  // making one or several RFQs from a requisition
  const [rfqBuilder, setRfqBuilder] = useState<{ requisitionId?: string } | null>(null);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [formData, setFormData] = useState<any>({});
  const [submitting, setSubmitting] = useState(false);
  const [showQuotationModal, setShowQuotationModal] = useState(false);
  const [selectedRfqForQuotation, setSelectedRfqForQuotation] = useState<any>(null);
  const [quotationData, setQuotationData] = useState<any>({});
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  // Invoices
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [invoiceForm, setInvoiceForm] = useState<any>({});
  const [payForm, setPayForm] = useState({ paid_amount: '', payment_date: '' });
  const [downloadingPdf, setDownloadingPdf] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && (!user || user.role !== 'PROCUREMENT')) router.replace('/login');
  }, [user, loading, router]);

  useEffect(() => {
    suppliersApi.getAll().then(r => setSuppliers(r.data?.suppliers || [])).catch(() => setSuppliers([]));
    requisitionsApi.getAll().then(r => setRequisitions(r.data?.requisitions || [])).catch(() => setRequisitions([]));
    rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || [])).catch(() => setRfqs([]));
    lposApi.getAll().then(r => setLpos(r.data?.lpos || [])).catch(() => setLpos([]));
    grnsApi.getAll().then(r => setGrns(r.data?.grns || [])).catch(() => setGrns([]));
    inventoryApi.getAll({ limit: 2000 }).then(r => setInventory(r.data?.items || [])).catch(() => setInventory([]));
    assetsApi.summary().then(r => { setAssetCount(r.data.total_active); setToTagCount(r.data.to_tag || 0); }).catch(() => {});
    inventoryApi.units().then(r => setUnits(r.data?.units || [])).catch(() => {});
    requisitionsApi.units().then(r => setUnitNames(r.data?.units || [])).catch(() => {});
    assetsApi.options().then(r => setAssetOptions(r.data)).catch(() => {});
    departmentsApi.getAll().then(r => setDepartments(Array.isArray(r.data) ? r.data : [])).catch(() => setDepartments([]));
    invoicesApi.getAll().then(r => setInvoices(r.data?.invoices || [])).catch(() => setInvoices([]));
  }, []);

  const refreshInvoices = () => invoicesApi.getAll().then(r => setInvoices(r.data?.invoices || [])).catch(() => {});

  const handleDownloadInvoicePdf = async (invoiceId: string) => {
    setDownloadingPdf(invoiceId);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('ntvc_access_token') : '';
      const url = invoicesApi.getPdfUrl(invoiceId);
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Failed to download');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `invoice-${invoiceId}.pdf`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      toast.error('Failed to download invoice PDF');
    } finally {
      setDownloadingPdf(null);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await invoicesApi.create(invoiceForm);
      toast.success('Invoice created successfully');
      refreshInvoices();
      setShowInvoiceModal(false);
      setInvoiceForm({});
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to create invoice');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setSubmitting(true);
    try {
      await invoicesApi.recordPayment(selectedInvoice.id, { paid_amount: parseFloat(payForm.paid_amount), payment_date: payForm.payment_date });
      toast.success('Payment recorded successfully');
      refreshInvoices();
      setShowPayModal(false);
      setPayForm({ paid_amount: '', payment_date: '' });
      setSelectedInvoice(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteInvoice = (id: string) => {
    toast('Delete this invoice? This cannot be undone.', {
      action: { label: 'Delete', onClick: async () => {
        try {
          await invoicesApi.delete(id);
          toast.success('Invoice deleted');
          refreshInvoices();
        } catch { toast.error('Failed to delete invoice'); }
      }},
      cancel: { label: 'Cancel', onClick: () => {} },
    });
  };

  const handleCreate = () => {
    if (tab === 'rfqs') { setRfqBuilder({}); return; }
    setEditingItem(null);
    setFormData(tab === 'requisitions' ? { priority: 'MEDIUM', lines: [blankLine()] } : {});
    setShowModal(true);
  };

  const handleEdit = (item: any) => {
    setEditingItem(item);
    if (tab === 'requisitions') {
      // every line of the requisition, so none is lost when it is saved
      const assetTypes: any[] = assetOptions?.categories || [];
      const lines = (item.items || []).map((l: any) => ({
        key: l.id || Math.random().toString(36).slice(2),
        item_type: l.item_type || '',
        inventory_item_id: l.item_type === 'CONSUMABLE' ? (l.inventory_item_id || 'NEW') : '',
        item_name: l.item_name || '',
        unit_of_measure: l.unit_of_measure || '',
        asset_class: l.asset_class || '',
        service_category: l.service_category || '',
        asset_new: l.item_type === 'ASSET' && !assetTypes.some(c => c.asset_class === l.asset_class && c.name === (l.asset_category || l.item_name)),
        description: l.description || '',
        quantity: String(l.quantity ?? ''),
        unit_price: l.unit_price != null ? String(l.unit_price) : '',
        specifications: l.specifications || '',
      }));
      setFormData({ id: item.id, priority: item.priority || 'MEDIUM', justification: item.justification || '', requester: requesterOf(item, unitNames), new_unit: item.unit_name || '', lines: lines.length ? lines : [blankLine()] });
    } else if (tab === 'lpos') {
      setFormData({ ...item, requester: requesterOf(item, unitNames), new_unit: item.unit_name || '' });
    } else {
      setFormData(item);
    }
    setShowModal(true);
  };

  const handleDelete = (id: string, api: any, itemName: string = 'item') => {
    toast(`Delete this ${itemName}? This action cannot be undone.`, {
      action: {
        label: 'Delete',
        onClick: async () => {
          try {
            await api.delete(id);
            // Refresh data
            if (tab === 'suppliers') suppliersApi.getAll().then(r => setSuppliers(r.data?.suppliers || []));
            if (tab === 'requisitions') requisitionsApi.getAll().then(r => setRequisitions(r.data?.requisitions || []));
            if (tab === 'rfqs') rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || []));
            if (tab === 'lpos') lposApi.getAll().then(r => setLpos(r.data?.lpos || []));
            if (tab === 'grns') grnsApi.getAll().then(r => setGrns(r.data?.grns || []));
            if (tab === 'inventory') inventoryApi.getAll({ limit: 2000 }).then(r => setInventory(r.data?.items || []));
            toast.success(`${itemName.charAt(0).toUpperCase() + itemName.slice(1)} deleted successfully`);
          } catch (err: any) {
            toast.error(err?.response?.data?.error || 'Failed to delete');
          }
        },
      },
      cancel: {
        label: 'Cancel',
        onClick: () => {},
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (tab === 'suppliers') {
        if (editingItem) {
          await suppliersApi.update(editingItem.id, formData);
        } else {
          await suppliersApi.create(formData);
        }
        suppliersApi.getAll().then(r => setSuppliers(r.data?.suppliers || []));
      } else if (tab === 'requisitions') {
        const lines: any[] = formData.lines || [];
        if (lines.length === 0) { toast.error('Add at least one item'); setSubmitting(false); return; }
        if (lines.some(l => !l.item_type)) { toast.error('Say whether each item is a consumable, an asset or a service'); setSubmitting(false); return; }
        const who = requesterPayload(formData);
        if (!who.department_id && !who.unit_name) { toast.error('Choose a department, or type the unit that needs the items'); setSubmitting(false); return; }
        const requisitionData = {
          ...who,
          priority: formData.priority || 'MEDIUM',
          justification: formData.justification,
          items: lines.map(l => ({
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
          })),
        };
        if (editingItem) {
          await requisitionsApi.update(editingItem.id, requisitionData);
        } else {
          await requisitionsApi.create(requisitionData);
        }
        requisitionsApi.getAll().then(r => setRequisitions(r.data?.requisitions || []));
        requisitionsApi.units().then(r => setUnitNames(r.data?.units || [])).catch(() => {});
      } else if (tab === 'rfqs') {
        const rfqData = {
          requisition_id: formData.requisition_id,
          title: formData.title,
          description: formData.description,
          opening_date: formData.opening_date,
          closing_date: formData.closing_date,
          supplier_ids: formData.supplier_ids || [],
        };
        if (editingItem) {
          await rfqsApi.update(editingItem.id, rfqData);
        } else {
          await rfqsApi.create(rfqData);
        }
        rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || []));
      } else if (tab === 'lpos') {
        const lpoData = {
          rfq_id: formData.rfq_id,
          supplier_id: formData.supplier_id,
          ...requesterPayload(formData),
          delivery_date: formData.delivery_date,
          payment_terms: formData.payment_terms,
          items: [], // Items will be populated from RFQ
        };
        if (editingItem) {
          await lposApi.update(editingItem.id, lpoData);
        } else {
          await lposApi.create(lpoData);
        }
        lposApi.getAll().then(r => setLpos(r.data?.lpos || []));
      } else if (tab === 'grns') {
        const grnData = {
          lpo_id: formData.lpo_id,
          notes: formData.notes,
          discrepancies: formData.discrepancies,
          items: [], // Items will be populated from LPO
        };
        if (editingItem) {
          await grnsApi.update(editingItem.id, grnData);
        } else {
          await grnsApi.create(grnData);
        }
        grnsApi.getAll().then(r => setGrns(r.data?.grns || []));
      } else if (tab === 'inventory') {
        if (editingItem) {
          await inventoryApi.update(editingItem.id, formData);
        } else {
          await inventoryApi.create(formData);
        }
        inventoryApi.getAll({ limit: 2000 }).then(r => setInventory(r.data?.items || []));
        inventoryApi.units().then(r => setUnits(r.data?.units || [])).catch(() => {});
      }
      setShowModal(false);
      setFormData({});
      setEditingItem(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string, api: any) => {
    try {
      if (tab === 'requisitions') {
        await api.approve(id, { status: 'APPROVED' });
        toast.success('Requisition approved');
      } else {
        await api.approve(id);
      }
      // Refresh data
      if (tab === 'suppliers') suppliersApi.getAll().then(r => setSuppliers(r.data?.suppliers || []));
      if (tab === 'requisitions') requisitionsApi.getAll().then(r => setRequisitions(r.data?.requisitions || []));
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to approve');
    }
  };

  const handleReject = async () => {
    if (!rejectingReqId) return;
    try {
      await requisitionsApi.approve(rejectingReqId, { status: 'REJECTED', rejection_reason: rejectionReason });
      requisitionsApi.getAll().then(r => setRequisitions(r.data?.requisitions || []));
      toast.success('Requisition rejected');
      setShowRejectModal(false);
      setRejectingReqId(null);
      setRejectionReason('');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to reject requisition');
    }
  };

  const handleSelectQuotation = async (rfqId: string, quotationId: string) => {
    try {
      await rfqsApi.award(rfqId, { quotation_id: quotationId });
      rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || []));
      toast.success('Quotation selected successfully');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to select quotation');
    }
  };

  const handleSubmitQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await rfqsApi.submitQuotation(selectedRfqForQuotation.id, quotationData);
      rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || []));
      setShowQuotationModal(false);
      setQuotationData({});
      setSelectedRfqForQuotation(null);
      toast.success('Quotation submitted successfully');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to submit quotation');
    }
  };

  const handleApproveLPO = async (id: string) => {
    try {
      await lposApi.approve(id);
      lposApi.getAll().then(r => setLpos(r.data?.lpos || []));
      toast.success('LPO approved successfully');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to approve LPO');
    }
  };

  const handleIssueLPO = async (id: string) => {
    try {
      await lposApi.issue(id);
      lposApi.getAll().then(r => setLpos(r.data?.lpos || []));
      toast.success('LPO issued successfully');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to issue LPO');
    }
  };

  const handleDownloadPdf = async (url: string, filename: string) => {
    setDownloadingPdf(filename);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('ntvc_access_token') : '';
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success('PDF downloaded');
    } catch {
      toast.error('Failed to download PDF');
    } finally {
      setDownloadingPdf(null);
    }
  };

  const handleDownloadLPO = (id: string, lpo_no: string) =>
    handleDownloadPdf(lposApi.getPdfUrl(id), `${lpo_no.replace(/\//g, '_')}.pdf`);

  const handleDownloadRFQ = (id: string, rfq_no: string) =>
    handleDownloadPdf(rfqsApi.getPdfUrl(id), `${rfq_no.replace(/\//g, '_')}.pdf`);

  const handleDownloadGRN = (id: string, grn_no: string) =>
    handleDownloadPdf(grnsApi.getPdfUrl(id), `${grn_no.replace(/\//g, '_')}.pdf`);

  const handleVerifyGRN = async (id: string, status: string) => {
    try {
      const r = await grnsApi.verify(id, { status });
      grnsApi.getAll().then(r => setGrns(r.data?.grns || []));
      inventoryApi.getAll({ limit: 2000 }).then(r => setInventory(r.data?.items || [])).catch(() => {});
      assetsApi.summary().then(r => { setAssetCount(r.data.total_active); setToTagCount(r.data.to_tag || 0); }).catch(() => {});
      const got = r.data?.received;
      const parts = got ? [
        got.stock_lines ? `${got.stock_lines} stock line${got.stock_lines > 1 ? 's' : ''} added to Inventory` : '',
        got.assets_to_tag ? `${got.assets_to_tag} asset${got.assets_to_tag > 1 ? 's' : ''} ready to tag in Assets` : '',
        got.services_accepted ? `${got.services_accepted} service${got.services_accepted > 1 ? 's' : ''} accepted as completed` : '',
      ].filter(Boolean) : [];
      toast.success(status === 'VERIFIED' ? `Verified${parts.length ? `: ${parts.join(', ')}` : ''}` : 'Rejected');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || `Failed to ${status.toLowerCase()} GRN`);
    }
  };

  const navGroups: NavGroup[] = [
    { heading: 'Purchasing', items: [
      { key: 'requisitions', label: 'Requisitions', icon: '📝', count: requisitions.length, hint: 'What departments have asked for' },
      { key: 'rfqs', label: 'RFQs', icon: '📋', count: rfqs.length, hint: 'Requests for quotation' },
      { key: 'lpos', label: 'LPOs', icon: '📄', count: lpos.length, hint: 'Local purchase orders' },
      { key: 'grns', label: 'GRNs', icon: '✅', count: grns.length, hint: 'Goods received and services completed' },
      { key: 'invoices', label: 'Invoices', icon: '🧾', count: invoices.length },
    ] },
    { heading: 'Stock & assets', items: [
      { key: 'assets', label: 'Assets', icon: '🏷️', count: assetCount, badge: toTagCount > 0 ? toTagCount : null, hint: toTagCount > 0 ? `${toTagCount} to tag` : 'The asset register' },
      { key: 'inventory', label: 'Inventory', icon: '📦', count: inventory.length },
    ] },
    { heading: 'Suppliers', items: [{ key: 'suppliers', label: 'Suppliers', icon: '🏢', count: suppliers.length }] },
    { heading: 'Reports', items: [{ key: 'reports', label: 'Reports', icon: '📑', hint: 'Requisition reports, viewed on screen then downloaded' }] },
  ];

  if (loading || !user) return <div className="min-h-screen grid place-items-center"><div className="h-10 w-10 rounded-full border-4 border-brand/30 border-t-brand animate-spin" /></div>;

  return (
    <PortalShell
      brand={{ title: 'Procurement Portal', subtitle: 'North Horr TVC', logoText: 'NT' }}
      groups={navGroups}
      active={tab}
      onNavigate={(k) => { setTab(k as TabKey);  }}
      user={{ email: user.email, role: 'PROCUREMENT' }}
      onChangePassword={() => { setShowPasswordChange(true); window.scrollTo({ top: 0 }); }}
      onLogout={() => { logout(); router.push('/login'); }}
      bottomKeys={['requisitions', 'lpos', 'assets', 'suppliers']}
    >

      {tab === 'reports' ? (
        <ReportCenter embedded onClose={() => setTab('suppliers')} initialReport="requisitions" />
      ) : (
      <main className="max-w-[120rem] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-6 sm:py-8">
        {showPasswordChange && (
          <div className="bg-white rounded-2xl p-6 mb-6 border border-stone/10 shadow-sm">
            <h2 className="font-display text-xl text-brand-dark mb-4">Change Password</h2>
            <ChangePassword />
            <button onClick={() => setShowPasswordChange(false)} className="mt-4 text-sm text-stone hover:text-brand transition">Cancel</button>
          </div>
        )}

        {tab === 'assets' ? <AssetRegister /> : (
        <div className="bg-white rounded-2xl border border-stone/10 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl text-brand-dark capitalize">{tab}</h2>
            {(tab === 'suppliers' || tab === 'requisitions' || tab === 'inventory' || tab === 'rfqs' || tab === 'lpos' || tab === 'grns') && (
              <button onClick={handleCreate} className="px-4 py-2 rounded-lg bg-brand text-cream text-sm font-semibold hover:bg-brand-dark transition">
                + Add New
              </button>
            )}
          </div>
          {tab === 'suppliers' && (
            <div className="space-y-4">
              {suppliers.length === 0 ? <p className="text-stone">No suppliers found</p> : 
                suppliers.map(s => (
                  <div key={s.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-brand-dark">{s.name}</div>
                      <div className="text-sm text-stone">{s.email} • {s.phone}</div>
                      <div className="text-xs mt-1">
                        <span className={`px-2 py-0.5 rounded-full ${s.is_approved ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                          {s.is_approved ? 'Approved' : 'Pending'}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {!s.is_approved && (
                        <button onClick={() => handleApprove(s.id, suppliersApi)} className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition">
                          Approve
                        </button>
                      )}
                      <button onClick={() => handleEdit(s)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">
                        Edit
                      </button>
                      <button onClick={() => handleDelete(s.id, suppliersApi, 'supplier')} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
          {tab === 'requisitions' && (
            <div className="space-y-4">
              {requisitions.length === 0 ? <p className="text-stone">No requisitions found</p> :
                requisitions.map(r => (
                  <div key={r.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-brand-dark">{r.requisition_no}</div>
                        <div className="text-sm text-stone mt-0.5">{r.department?.name || r.unit_name} &bull; {r.items?.length || 0} item{r.items?.length !== 1 ? 's' : ''} &bull; KES {r.total_amount?.toLocaleString()}</div>
                        {r.requester?.email && <div className="text-xs text-stone">Requested by: {r.requester.email}</div>}
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.status === 'APPROVED' ? 'bg-green-100 text-green-800' : r.status === 'PENDING_APPROVAL' ? 'bg-yellow-100 text-yellow-800' : r.status === 'DRAFT' ? 'bg-gray-100 text-gray-800' : r.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-stone/20 text-stone'}`}>
                            {r.status.replace('_', ' ')}
                          </span>
                          {r.priority && (
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.priority === 'URGENT' || r.priority === 'HIGH' ? 'bg-red-100 text-red-800' : r.priority === 'MEDIUM' ? 'bg-yellow-100 text-yellow-800' : 'bg-green-100 text-green-800'}`}>
                              {r.priority}
                            </span>
                          )}
                        </div>
                        {/* Items List */}
                        {r.items && r.items.length > 0 && (
                          <div className="mt-3 bg-white rounded-lg border border-stone/10 overflow-hidden">
                            <table className="w-full text-xs">
                              <thead className="bg-stone/5">
                                <tr>
                                  <th className="px-3 py-2 text-left text-stone font-medium">Item</th>
                                  <th className="px-3 py-2 text-right text-stone font-medium">Qty</th>
                                  <th className="px-3 py-2 text-right text-stone font-medium">Unit Price</th>
                                  <th className="px-3 py-2 text-right text-stone font-medium">Total</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone/5">
                                {r.items.map((item: any) => (
                                  <tr key={item.id}>
                                    <td className="px-3 py-2 font-medium text-brand-dark">{item.item_name} <KindBadge type={item.item_type} />{item.service_category && <span className="text-stone font-normal"> · {item.service_category}</span>}{item.description && <span className="text-stone font-normal"> — {item.description}</span>}</td>
                                    <td className="px-3 py-2 text-right">{withUnit(item.quantity, item.unit_of_measure)}</td>
                                    <td className="px-3 py-2 text-right">KES {item.unit_price?.toLocaleString() || '—'}</td>
                                    <td className="px-3 py-2 text-right font-medium">KES {item.total_price?.toLocaleString() || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {r.justification && (
                          <div className="mt-2 text-xs text-stone italic">&ldquo;{r.justification}&rdquo;</div>
                        )}
                        {rfqs.some(q => q.requisition_id === r.id) && (
                          <div className="mt-2 text-xs text-stone">RFQs: {rfqs.filter(q => q.requisition_id === r.id).map(q => `${q.rfq_no} (${(q.items || []).length} item${(q.items || []).length === 1 ? '' : 's'})`).join(', ')}</div>
                        )}
                        {r.status === 'REJECTED' && r.rejection_reason && (
                          <div className="mt-2 flex items-start gap-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                            <span className="text-red-500 text-sm mt-0.5">⚠</span>
                            <div>
                              <div className="text-xs font-semibold text-red-700">Rejection Reason</div>
                              <div className="text-xs text-red-600 mt-0.5">{r.rejection_reason}</div>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col gap-2 flex-shrink-0">
                        {(r.status === 'APPROVED' || r.status === 'ORDERED') && (
                          <button onClick={() => setRfqBuilder({ requisitionId: r.id })} className="px-3 py-1 rounded-lg bg-brand text-cream text-sm font-semibold hover:bg-brand-dark transition">Create RFQs</button>
                        )}
                        {r.status === 'DRAFT' && (
                          <button onClick={() => requisitionsApi.submit(r.id).then(() => requisitionsApi.getAll().then(res => setRequisitions(res.data?.requisitions || [])))} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">
                            Submit
                          </button>
                        )}
                        {r.status === 'PENDING_APPROVAL' && (
                          <>
                            <button onClick={() => handleApprove(r.id, requisitionsApi)} className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition">
                              Approve
                            </button>
                            <button onClick={() => { setRejectingReqId(r.id); setRejectionReason(''); setShowRejectModal(true); }} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">
                              Reject
                            </button>
                          </>
                        )}
                        {r.status === 'DRAFT' && (
                          <>
                            <button onClick={() => handleEdit(r)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">Edit</button>
                            <button onClick={() => handleDelete(r.id, requisitionsApi, 'requisition')} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">Delete</button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
          {tab === 'rfqs' && (
            <div className="space-y-4">
              {rfqs.length === 0 ? <p className="text-stone">No RFQs found</p> :
                rfqs.map(r => (
                  <div key={r.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <div className="font-semibold text-brand-dark">{r.rfq_no || r.title}</div>
                        <div className="text-sm text-brand-dark">{r.title}</div>
                        <div className="text-xs text-stone max-w-3xl">{(r.items || r.requisition?.items || []).map((i: any) => i.item_name).join(', ')}</div>
                        <div className="text-sm text-stone">{r.requisition?.requisition_no} • {r.requisition?.department?.name || r.requisition?.unit_name} • {(r.items || r.requisition?.items)?.length || 0} items</div>
                        <div className="text-xs text-stone">Closing: {r.closing_date ? new Date(r.closing_date).toLocaleDateString() : 'N/A'}</div>
                      </div>
                      <div className="flex gap-2">
                        {r.status === 'OPEN' && (
                          <>
                            <button onClick={() => { setSelectedRfqForQuotation(r); setShowQuotationModal(true); setQuotationData({}); }} className="px-3 py-1 rounded-lg bg-purple-100 text-purple-800 text-sm hover:bg-purple-200 transition">Submit Quotation</button>
                            <button onClick={() => handleEdit(r)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">Edit</button>
                          </>
                        )}
                        <button
                          onClick={() => handleDownloadRFQ(r.id, r.rfq_no || r.title)}
                          disabled={downloadingPdf === `${(r.rfq_no || r.title).replace(/\//g, '_')}.pdf`}
                          className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition disabled:opacity-50"
                        >
                          {downloadingPdf === `${(r.rfq_no || r.title).replace(/\//g, '_')}.pdf` ? '⏳' : '📄 PDF'}
                        </button>
                      </div>
                    </div>
                    <div className="text-xs mt-1 mb-3">
                      <span className={`px-2 py-0.5 rounded-full ${r.status === 'CLOSED' ? 'bg-red-100 text-red-800' : r.status === 'AWARDED' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                        {r.status}
                      </span>
                    </div>
                    {r.quotations && r.quotations.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-stone/10">
                        <div className="text-sm font-medium text-brand-dark mb-2">Quotations</div>
                        <div className="space-y-2">
                          {r.quotations.map((q: any) => (
                            <div key={q.id} className="flex items-center justify-between p-2 bg-white rounded-lg border border-stone/10">
                              <div>
                                <div className="text-sm font-medium">{q.supplier?.name}</div>
                                <div className="text-xs text-stone">KES {q.amount?.toLocaleString()}</div>
                              </div>
                              {r.status === 'OPEN' && (
                                <button onClick={() => handleSelectQuotation(r.id, q.id)} className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition">Select</button>
                              )}
                              {q.is_selected && (
                                <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-800 text-xs">Selected</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              }
            </div>
          )}
          {tab === 'lpos' && (
            <div className="space-y-4">
              {lpos.length === 0 ? <p className="text-stone">No LPOs found</p> :
                lpos.map(l => (
                  <div key={l.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-brand-dark">{l.lpo_no}</div>
                      <div className="text-sm text-stone">{l.supplier?.name} • {l.department?.name || l.unit_name}</div>
                      <div className="text-sm text-stone">KES {l.total_amount?.toLocaleString()}</div>
                      <div className="text-xs mt-1">
                        <span className={`px-2 py-0.5 rounded-full ${l.status === 'ISSUED' ? 'bg-green-100 text-green-800' : l.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : 'bg-yellow-100 text-yellow-800'}`}>
                          {l.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {l.status === 'DRAFT' && (
                        <button onClick={() => handleApproveLPO(l.id)} className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition">Approve</button>
                      )}
                      {l.status === 'APPROVED' && (
                        <button onClick={() => handleIssueLPO(l.id)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">Issue</button>
                      )}
                      <button
                        onClick={() => handleDownloadLPO(l.id, l.lpo_no)}
                        disabled={downloadingPdf === `${l.lpo_no.replace(/\//g, '_')}.pdf`}
                        className="px-3 py-1 rounded-lg bg-purple-100 text-purple-800 text-sm hover:bg-purple-200 transition disabled:opacity-50"
                      >
                        {downloadingPdf === `${l.lpo_no.replace(/\//g, '_')}.pdf` ? '⏳' : '📄 PDF'}
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
          {tab === 'grns' && (
            <div className="space-y-4">
              {grns.length === 0 ? <p className="text-stone">No GRNs found</p> :
                grns.map(g => (
                  <div key={g.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-brand-dark">{g.grn_no}{(g.items || []).length > 0 && (g.items || []).every((i: any) => i.item_type === 'SERVICE') && <span className="ml-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-teal-100 text-teal-800 align-middle">Service completion</span>}</div>
                      <div className="text-sm text-stone">{g.lpo?.lpo_no} • {g.lpo?.supplier?.name}</div>
                      <div className="text-sm text-stone">{g.items?.length || 0} line{g.items?.length === 1 ? '' : 's'}: {(g.items || []).map((i: any) => `${withUnit(i.quantity_accepted, i.unit_of_measure)} ${i.item_name}`).join(', ')}</div>
                      {g.status === 'PENDING' && (g.items || []).some((i: any) => !i.item_type) && <div className="text-xs text-amber-700 mt-0.5">Some lines still need to be marked as consumable, asset or service before this can be verified.</div>}
                      <div className="text-xs mt-1">
                        <span className={`px-2 py-0.5 rounded-full ${g.status === 'VERIFIED' ? 'bg-green-100 text-green-800' : g.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>
                          {g.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setGrnLines(g.id)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">{g.status === 'PENDING' ? 'Review lines' : 'Lines'}</button>
                      {g.status === 'PENDING' && (
                        <button onClick={() => handleVerifyGRN(g.id, 'VERIFIED')} className="px-3 py-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition">Verify</button>
                      )}
                      {g.status === 'PENDING' && (
                        <button onClick={() => handleVerifyGRN(g.id, 'REJECTED')} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">Reject</button>
                      )}
                      <button
                        onClick={() => handleDownloadGRN(g.id, g.grn_no)}
                        disabled={downloadingPdf === `${g.grn_no.replace(/\//g, '_')}.pdf`}
                        className="px-3 py-1 rounded-lg bg-purple-100 text-purple-800 text-sm hover:bg-purple-200 transition disabled:opacity-50"
                      >
                        {downloadingPdf === `${g.grn_no.replace(/\//g, '_')}.pdf` ? '⏳' : '📄 PDF'}
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
          {tab === 'inventory' && (
            <div className="space-y-4">
              {inventory.length === 0 ? <p className="text-stone">No inventory items found</p> :
                inventory.map(i => (
                  <div key={i.id} className="p-4 bg-cream-deep/50 rounded-xl border border-stone/10 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-brand-dark">{i.name || i.item_name}</div>
                      <div className="text-sm text-stone">Stock: {withUnit(i.current_stock ?? i.quantity, i.unit_of_measure)}{i.location ? ` • Location: ${i.location}` : ''}{!i.unit_of_measure && <span className="ml-2 text-xs text-amber-700">no unit of measure</span>}</div>
                      <div className="text-xs mt-1">
                        <span className={`px-2 py-0.5 rounded-full ${(i.current_stock || i.quantity) > i.reorder_level ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                          {(i.current_stock || i.quantity) > i.reorder_level ? 'In Stock' : 'Low Stock'}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handleEdit(i)} className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 text-sm hover:bg-blue-200 transition">
                        Edit
                      </button>
                      <button onClick={() => handleDelete(i.id, inventoryApi, 'inventory item')} className="px-3 py-1 rounded-lg bg-red-100 text-red-800 text-sm hover:bg-red-200 transition">
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
        </div>
        )}
      </main>
      )}

      {rfqBuilder && (
        <RfqBuilder requisitions={requisitions} rfqs={rfqs} suppliers={suppliers} initialRequisitionId={rfqBuilder.requisitionId}
          onClose={() => setRfqBuilder(null)} onCreated={() => { rfqsApi.getAll({ limit: 200 }).then(r => setRfqs(r.data?.rfqs || [])); }} />
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 py-10">
          <div className={`bg-white rounded-3xl p-8 w-full ${tab === 'requisitions' ? 'max-w-3xl' : 'max-w-2xl'} shadow-2xl max-h-[90vh] flex flex-col`}>
            <h2 className="font-display text-xl text-brand-dark mb-4">{editingItem ? 'Edit' : 'Create'} {tab === 'inventory' ? 'Inventory Item' : tab === 'rfqs' ? 'RFQ' : tab === 'lpos' ? 'LPO' : tab === 'grns' ? 'GRN' : tab.slice(0, -1)}</h2>
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-4">
              {tab === 'suppliers' && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Name *</label>
                    <input name="name" required value={formData.name || ''} onChange={(e) => setFormData({...formData, name: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Email *</label>
                    <input name="email" type="email" required value={formData.email || ''} onChange={(e) => setFormData({...formData, email: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Phone *</label>
                    <input name="phone" required value={formData.phone || ''} onChange={(e) => setFormData({...formData, phone: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Address</label>
                    <input name="address" value={formData.address || ''} onChange={(e) => setFormData({...formData, address: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Category</label>
                    <input name="category" value={formData.category || ''} onChange={(e) => setFormData({...formData, category: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                </>
              )}
              {tab === 'requisitions' && (
                <>
                  <RequesterField form={formData} set={(patch) => setFormData((f: any) => ({ ...f, ...patch }))} departments={departments} unitNames={unitNames} />
                  <RequisitionLines lines={formData.lines || []} setLines={(l) => setFormData((f: any) => ({ ...f, lines: l }))} inventory={inventory} units={units} assetOptions={assetOptions} />
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Priority</label>
                    <select name="priority" value={formData.priority || 'MEDIUM'} onChange={(e) => setFormData({...formData, priority: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="URGENT">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Justification</label>
                    <textarea name="justification" value={formData.justification || ''} onChange={(e) => setFormData({...formData, justification: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} />
                  </div>
                </>
              )}
              {tab === 'rfqs' && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Requisition *</label>
                    <select name="requisition_id" required value={formData.requisition_id || ''} onChange={(e) => setFormData({...formData, requisition_id: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                      <option value="">Select Approved Requisition</option>
                      {requisitions.filter(r => r.status === 'APPROVED').map(r => <option key={r.id} value={r.id}>{r.requisition_no} - {r.department?.name || r.unit_name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Title *</label>
                    <input name="title" required value={formData.title || ''} onChange={(e) => setFormData({...formData, title: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Description</label>
                    <textarea name="description" value={formData.description || ''} onChange={(e) => setFormData({...formData, description: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Opening Date *</label>
                      <input name="opening_date" type="date" required value={formData.opening_date || ''} onChange={(e) => setFormData({...formData, opening_date: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Closing Date *</label>
                      <input name="closing_date" type="date" required value={formData.closing_date || ''} onChange={(e) => setFormData({...formData, closing_date: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Invite Suppliers</label>
                    <div className="space-y-2 max-h-32 overflow-y-auto border border-stone/25 rounded-xl p-3">
                      {suppliers.filter(s => s.is_approved).map(s => (
                        <label key={s.id} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={formData.supplier_ids?.includes(s.id)} onChange={(e) => {
                            const ids = formData.supplier_ids || [];
                            if (e.target.checked) {
                              setFormData({...formData, supplier_ids: [...ids, s.id]});
                            } else {
                              setFormData({...formData, supplier_ids: ids.filter((id: string) => id !== s.id)});
                            }
                          }} />
                          {s.name}
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {tab === 'lpos' && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">RFQ *</label>
                    <select name="rfq_id" required value={formData.rfq_id || ''} onChange={(e) => { const q = rfqs.find(x => x.id === e.target.value); setFormData({ ...formData, rfq_id: e.target.value, ...(q?.awarded_to ? { supplier_id: q.awarded_to } : {}) }); }} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                      <option value="">Select Awarded RFQ</option>
                      {rfqs.filter(r => r.status === 'AWARDED').map(r => <option key={r.id} value={r.id}>{r.rfq_no || r.title} - {r.requisition?.department?.name || r.requisition?.unit_name}</option>)}
                    </select>
                    {formData.rfq_id && <p className="text-xs text-stone mt-1.5">Items ordered: {(rfqs.find(r => r.id === formData.rfq_id)?.items || []).map((i: any) => i.item_name).join(', ') || '—'}</p>}
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Supplier *</label>
                    <select name="supplier_id" required value={formData.supplier_id || ''} onChange={(e) => setFormData({...formData, supplier_id: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                      <option value="">Select Supplier</option>
                      {suppliers.filter(s => s.is_approved).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <RequesterField form={formData} set={(patch) => setFormData((f: any) => ({ ...f, ...patch }))} departments={departments} unitNames={unitNames} />
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Delivery Date</label>
                    <input name="delivery_date" type="date" value={formData.delivery_date || ''} onChange={(e) => setFormData({...formData, delivery_date: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Payment Terms</label>
                    <textarea name="payment_terms" value={formData.payment_terms || ''} onChange={(e) => setFormData({...formData, payment_terms: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} />
                  </div>
                </>
              )}
              {tab === 'grns' && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">LPO *</label>
                    <select name="lpo_id" required value={formData.lpo_id || ''} onChange={(e) => setFormData({...formData, lpo_id: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                      <option value="">Select Issued LPO</option>
                      {lpos.filter(l => l.status === 'ISSUED' || l.status === 'APPROVED').map(l => <option key={l.id} value={l.id}>{l.lpo_no} - {l.supplier?.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Notes</label>
                    <textarea name="notes" value={formData.notes || ''} onChange={(e) => setFormData({...formData, notes: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-brand-dark mb-1.5">Discrepancies</label>
                    <textarea name="discrepancies" value={formData.discrepancies || ''} onChange={(e) => setFormData({...formData, discrepancies: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} />
                  </div>
                </>
              )}
              {tab === 'inventory' && (
                <>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Item Name *</label>
                      <input name="name" required value={formData.name || ''} onChange={(e) => setFormData({...formData, name: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Item Code {!editingItem && <span className="font-normal text-stone">(optional, made for you)</span>}</label>
                      <input name="item_code" disabled={!!editingItem} value={formData.item_code || ''} onChange={(e) => setFormData({...formData, item_code: e.target.value})} placeholder="STK-0001" className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Unit of measure <span className="font-normal text-stone">(optional)</span></label>
                      <UnitInput id="inv-units" value={formData.unit_of_measure || ''} onChange={(v) => setFormData({...formData, unit_of_measure: v})} units={units} />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Category</label>
                      <input name="category" value={formData.category || ''} onChange={(e) => setFormData({...formData, category: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {!editingItem && (
                      <div>
                        <label className="block text-sm font-semibold text-brand-dark mb-1.5">Opening stock {formData.unit_of_measure ? `(${formData.unit_of_measure})` : ''}</label>
                        <input name="current_stock" type="number" min={0} value={formData.current_stock || ''} onChange={(e) => setFormData({...formData, current_stock: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                      </div>
                    )}
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Unit cost (KES)</label>
                      <input name="unit_cost" type="number" min={0} value={formData.unit_cost ?? ''} onChange={(e) => setFormData({...formData, unit_cost: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Location</label>
                      <input name="location" value={formData.location || ''} onChange={(e) => setFormData({...formData, location: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-brand-dark mb-1.5">Reorder level {formData.unit_of_measure ? `(${formData.unit_of_measure})` : ''}</label>
                      <input name="reorder_level" type="number" min={0} value={formData.reorder_level || ''} onChange={(e) => setFormData({...formData, reorder_level: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                    </div>
                  </div>
                </>
              )}
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="flex-1 py-3 rounded-xl bg-brand text-cream font-semibold hover:bg-brand-dark transition disabled:opacity-50">
                  {submitting ? 'Saving...' : (editingItem ? 'Update' : 'Create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showQuotationModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-stone/10">
              <h3 className="text-xl font-bold text-brand-dark">Submit Quotation</h3>
              <p className="text-sm text-stone mt-1">RFQ: {selectedRfqForQuotation?.rfq_no || selectedRfqForQuotation?.title}</p>
            </div>
            <form onSubmit={handleSubmitQuotation} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Supplier *</label>
                <select required value={quotationData.supplier_id || ''} onChange={(e) => setQuotationData({...quotationData, supplier_id: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                  <option value="">Select Supplier</option>
                  {suppliers.filter(s => s.is_approved).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Quotation Number *</label>
                <input required type="text" value={quotationData.quotation_no || ''} onChange={(e) => setQuotationData({...quotationData, quotation_no: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="e.g., QT-2024-001" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Amount (KES) *</label>
                <input required type="number" value={quotationData.amount || ''} onChange={(e) => setQuotationData({...quotationData, amount: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="0.00" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Currency</label>
                <select value={quotationData.currency || 'KES'} onChange={(e) => setQuotationData({...quotationData, currency: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                  <option value="KES">KES</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Validity Period (days)</label>
                <input type="number" value={quotationData.validity_period || ''} onChange={(e) => setQuotationData({...quotationData, validity_period: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="e.g., 30" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Notes</label>
                <textarea value={quotationData.notes || ''} onChange={(e) => setQuotationData({...quotationData, notes: e.target.value})} className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" rows={2} placeholder="Additional details..." />
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setShowQuotationModal(false)} className="flex-1 py-3 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition">
                  Cancel
                </button>
                <button type="submit" className="flex-1 py-3 rounded-xl bg-brand text-cream font-semibold hover:bg-brand-dark transition">
                  Submit Quotation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Requisition Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 w-full max-w-md shadow-2xl">
            <h2 className="font-display text-xl text-brand-dark mb-2">Reject Requisition</h2>
            <p className="text-sm text-stone mb-4">Please provide a reason for rejection. This will be visible to the department head.</p>
            <textarea
              value={rejectionReason}
              onChange={e => setRejectionReason(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-red-400 transition text-sm"
              rows={4}
              placeholder="e.g. Budget not available for this quarter, please resubmit in Q2..."
            />
            <div className="flex gap-3 mt-4">
              <button
                type="button"
                onClick={() => { setShowRejectModal(false); setRejectingReqId(null); setRejectionReason(''); }}
                className="flex-1 py-2.5 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                disabled={!rejectionReason.trim()}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 transition disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── INVOICES TAB CONTENT ── */}
      {tab === 'invoices' && (
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-2xl text-brand-dark">Supplier Invoices</h2>
              <p className="text-sm text-stone mt-1">Manage and download invoices from suppliers against LPOs.</p>
            </div>
            <button onClick={() => { setInvoiceForm({}); setShowInvoiceModal(true); }}
              className="px-5 py-2.5 rounded-xl bg-brand text-cream font-semibold text-sm hover:bg-brand-dark transition shadow">
              + New Invoice
            </button>
          </div>

          {invoices.length === 0 ? (
            <div className="text-center py-16 text-stone">No invoices found. Create one to get started.</div>
          ) : (
            <div className="bg-white rounded-2xl border border-stone/15 overflow-hidden shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-cream-deep text-stone text-xs uppercase tracking-wide">
                  <tr>
                    <th className="px-5 py-3 text-left">Invoice No</th>
                    <th className="px-5 py-3 text-left">Supplier</th>
                    <th className="px-5 py-3 text-left">LPO</th>
                    <th className="px-5 py-3 text-right">Amount (KES)</th>
                    <th className="px-5 py-3 text-right">Paid (KES)</th>
                    <th className="px-5 py-3 text-left">Due Date</th>
                    <th className="px-5 py-3 text-left">Status</th>
                    <th className="px-5 py-3 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone/10">
                  {invoices.map((inv: any) => (
                    <tr key={inv.id} className="hover:bg-cream-deep/50 transition">
                      <td className="px-5 py-4 font-mono text-xs text-brand-dark">{inv.invoice_no}</td>
                      <td className="px-5 py-4">{inv.supplier?.name || '—'}</td>
                      <td className="px-5 py-4 text-xs text-stone">{inv.lpo?.lpo_no || '—'}</td>
                      <td className="px-5 py-4 text-right font-semibold">{Number(inv.amount || 0).toLocaleString()}</td>
                      <td className="px-5 py-4 text-right text-green-700">{Number(inv.paid_amount || 0).toLocaleString()}</td>
                      <td className="px-5 py-4 text-xs">{inv.due_date ? new Date(inv.due_date).toLocaleDateString() : '—'}</td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          inv.status === 'PAID' ? 'bg-green-100 text-green-800' :
                          inv.status === 'PARTIAL' ? 'bg-yellow-100 text-yellow-800' :
                          inv.status === 'OVERDUE' ? 'bg-red-100 text-red-800' :
                          'bg-stone/10 text-stone'
                        }`}>{inv.status}</span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleDownloadInvoicePdf(inv.id)}
                            disabled={downloadingPdf === inv.id}
                            title="Download PDF"
                            className="px-3 py-1.5 rounded-lg bg-brand text-cream text-xs font-semibold hover:bg-brand-dark transition disabled:opacity-50">
                            {downloadingPdf === inv.id ? '...' : '⬇ PDF'}
                          </button>
                          {inv.status !== 'PAID' && (
                            <button
                              onClick={() => { setSelectedInvoice(inv); setPayForm({ paid_amount: '', payment_date: new Date().toISOString().split('T')[0] }); setShowPayModal(true); }}
                              className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700 transition">
                              Record Payment
                            </button>
                          )}
                          <button onClick={() => handleDeleteInvoice(inv.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 transition">
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Invoice Modal */}
      {showInvoiceModal && (
        <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 w-full max-w-lg shadow-2xl">
            <h2 className="font-display text-xl text-brand-dark mb-6">New Supplier Invoice</h2>
            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-brand-dark mb-1.5">LPO</label>
                  <select value={invoiceForm.lpo_id || ''} onChange={e => setInvoiceForm({...invoiceForm, lpo_id: e.target.value})}
                    className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                    <option value="">Select LPO</option>
                    {lpos.map((l: any) => <option key={l.id} value={l.id}>{l.lpo_no} - {l.supplier?.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-brand-dark mb-1.5">Supplier</label>
                  <select value={invoiceForm.supplier_id || ''} onChange={e => setInvoiceForm({...invoiceForm, supplier_id: e.target.value})}
                    className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm">
                    <option value="">Select Supplier</option>
                    {suppliers.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Invoice Number</label>
                <input type="text" required value={invoiceForm.invoice_no || ''} onChange={e => setInvoiceForm({...invoiceForm, invoice_no: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="e.g. INV-2026-001" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-brand-dark mb-1.5">Amount (KES)</label>
                  <input type="number" required min="0" step="0.01" value={invoiceForm.amount || ''} onChange={e => setInvoiceForm({...invoiceForm, amount: e.target.value})}
                    className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="0.00" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-brand-dark mb-1.5">Invoice Date</label>
                  <input type="date" required value={invoiceForm.invoice_date || ''} onChange={e => setInvoiceForm({...invoiceForm, invoice_date: e.target.value})}
                    className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Due Date</label>
                <input type="date" value={invoiceForm.due_date || ''} onChange={e => setInvoiceForm({...invoiceForm, due_date: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setShowInvoiceModal(false)}
                  className="flex-1 py-3 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition">Cancel</button>
                <button type="submit" disabled={submitting}
                  className="flex-1 py-3 rounded-xl bg-brand text-cream font-semibold hover:bg-brand-dark transition disabled:opacity-60">
                  {submitting ? 'Saving...' : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {showPayModal && selectedInvoice && (
        <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 w-full max-w-md shadow-2xl">
            <h2 className="font-display text-xl text-brand-dark mb-1">Record Payment</h2>
            <p className="text-sm text-stone mb-6">Invoice: <span className="font-semibold">{selectedInvoice.invoice_no}</span> — Balance: <span className="font-semibold">KES {Number((selectedInvoice.amount || 0) - (selectedInvoice.paid_amount || 0)).toLocaleString()}</span></p>
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Amount Paid (KES)</label>
                <input type="number" required min="0.01" step="0.01" value={payForm.paid_amount} onChange={e => setPayForm({...payForm, paid_amount: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" placeholder="0.00" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-brand-dark mb-1.5">Payment Date</label>
                <input type="date" required value={payForm.payment_date} onChange={e => setPayForm({...payForm, payment_date: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-stone/25 bg-white focus:outline-none focus:border-brand transition text-sm" />
              </div>
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => { setShowPayModal(false); setSelectedInvoice(null); }}
                  className="flex-1 py-3 rounded-xl border border-stone/25 text-stone font-semibold hover:bg-stone/5 transition">Cancel</button>
                <button type="submit" disabled={submitting}
                  className="flex-1 py-3 rounded-xl bg-green-600 text-white font-semibold hover:bg-green-700 transition disabled:opacity-60">
                  {submitting ? 'Saving...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {grnLines && (
        <GrnLinesDialog grnId={grnLines} units={units} assetOptions={assetOptions} onClose={() => setGrnLines(null)}
          onChanged={() => grnsApi.getAll().then(r => setGrns(r.data?.grns || [])).catch(() => {})} />
      )}
    </PortalShell>
  );
}
