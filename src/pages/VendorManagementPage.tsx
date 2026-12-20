import React, { useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, Search } from 'lucide-react';
import { db, makeSafeId } from '../lib/firebase.ts';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency, type Vendor } from '../types/domain.ts';
import { Modal, PageHeader, StatusLabel } from '../components/ui/Primitives.tsx';

export function VendorManagementPage() {
  const { data, refresh } = useWorkspace();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('IT Hardware');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [rating, setRating] = useState('4.5');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const canManage = profile && (profile.role === 'administrator' || profile.role === 'procurement_officer');

  const filtered = data.vendors.filter(
    (v) =>
      v.name.toLowerCase().includes(search.toLowerCase()) ||
      v.code.toLowerCase().includes(search.toLowerCase()) ||
      v.category.toLowerCase().includes(search.toLowerCase())
  );

  const openCreate = () => {
    setEditing(null);
    setCode(`VND-00${data.vendors.length + 1}`);
    setName('');
    setCategory('IT Hardware');
    setContactName('');
    setContactEmail('');
    setRating('4.2');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (v: Vendor) => {
    setEditing(v);
    setCode(v.code);
    setName(v.name);
    setCategory(v.category);
    setContactName(v.contactName || '');
    setContactEmail(v.contactEmail || '');
    setRating(String(v.rating));
    setNotes(v.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    const now = new Date().toISOString();
    try {
      const id = editing?.id || makeSafeId('vnd');
      await setDoc(doc(db, 'vendors', id), {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        category: category.trim(),
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        verificationStatus: editing?.verificationStatus || 'pending',
        registrationStatus: editing?.registrationStatus || 'registered',
        active: editing ? editing.active : true,
        rating: Math.max(0, Math.min(5, Number(rating) || 4)),
        totalOrders: editing?.totalOrders || 0,
        notes: notes.trim(),
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      notify({ title: editing ? 'Vendor updated' : 'Vendor added', description: name, type: 'success' });
      setModalOpen(false);
      await refresh();
    } catch (err) {
      notify({ title: 'Could not save vendor', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (v: Vendor, updates: Partial<Vendor>, label: string) => {
    if (!canManage) return;
    try {
      await updateDoc(doc(db, 'vendors', v.id), { ...updates, updatedAt: new Date().toISOString() });
      notify({ title: `${v.name}: ${label}`, type: 'success' });
      await refresh();
    } catch (err) {
      notify({ title: 'Action failed', description: err instanceof Error ? err.message : '', type: 'error' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Vendor Management"
        description="Registered vendor directory. Under POL-004, only verified and active vendors qualify for RFQ comparison and purchase order issuance."
        actions={
          canManage ? (
            <button onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-[#344B68] border border-[#344B68] px-3.5 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]">
              <Plus className="w-3.5 h-3.5" />
              Add Vendor
            </button>
          ) : null
        }
      />

      <section className="mb-6 rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden grid md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-6 flex flex-col justify-center">
          <p className="text-[14px] font-medium text-[#202B3A]">
            Supplier eligibility & compliance
          </p>
          <h2 className="text-[20px] font-semibold text-[#202B3A] mt-1">
            {data.vendors.filter((v) => v.verificationStatus === 'verified').length} verified suppliers ready for procurement
          </h2>
          <p className="text-[14px] text-[#202B3A] mt-1.5 leading-relaxed max-w-xl">
            Under corporate procurement policy POL-004, unverified vendors are automatically flagged before purchase order issuance.
          </p>
        </div>
        <div className="hidden md:block md:col-span-5 relative bg-[#FFFFFF] min-h-[156px]">
          <img
            src="/src/assets/images/vendor_procurement_meeting_1797714186263.jpg"
            alt="Procurement executives reviewing vendor contracts"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      <div className="mb-4 max-w-md relative">
        <Search className="w-4 h-4 text-[#202B3A] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search vendors by name, code, or category..."
          className="w-full pl-9 pr-3 py-2 text-[15px] rounded-md border border-[#DCE2E9] bg-[#FFFFFF] text-[#202B3A]"
        />
      </div>

      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-x-auto mb-8">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
              <th className="py-2.5 px-5">Code</th>
              <th className="py-2.5 px-3">Vendor</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3">Verification</th>
              <th className="py-2.5 px-3 text-right">Rating</th>
              <th className="py-2.5 px-3 text-right">Orders</th>
              <th className="py-2.5 px-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
            {filtered.map((v) => (
              <tr key={v.id} className="hover:bg-[#EDF1F5]">
                <td className="py-3 px-5 font-mono text-[#202B3A]">{v.code}</td>
                <td className="py-3 px-3">
                  <p className="font-medium text-[#202B3A]">{v.name}</p>
                  <p className="text-[13px] text-[#202B3A]">{v.contactName} · {v.contactEmail}</p>
                </td>
                <td className="py-3 px-3 text-[#202B3A]">{v.category}</td>
                <td className="py-3 px-3">
                  <StatusLabel status={v.verificationStatus} />
                  {!v.active && <span className="ml-2 text-[#202B3A]">Inactive</span>}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{v.rating.toFixed(1)}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">{v.totalOrders || 0}</td>
                <td className="py-3 px-5 text-right whitespace-nowrap">
                  {canManage && (
                    <div className="inline-flex items-center gap-2">
                      {v.verificationStatus !== 'verified' && (
                        <button
                          onClick={() => updateStatus(v, { verificationStatus: 'verified', registrationStatus: 'registered', active: true }, 'Verified')}
                          className="text-[#202B3A] font-medium hover:underline"
                        >
                          Verify
                        </button>
                      )}
                      <button
                        onClick={() => updateStatus(v, { active: !v.active }, v.active ? 'Deactivated' : 'Activated')}
                        className="text-[#202B3A] hover:underline"
                      >
                        {v.active ? 'Disable' : 'Enable'}
                      </button>
                      <button onClick={() => openEdit(v)} className="text-[#202B3A] hover:underline">
                        Edit
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Purchase Orders Register */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#DCE2E9]">
          <h2 className="text-[15px] font-semibold">Simulated Purchase Orders ({data.purchaseOrders.length})</h2>
        </div>
        {data.purchaseOrders.length === 0 ? (
          <p className="text-[14px] text-[#202B3A] py-8 text-center">No purchase orders generated yet.</p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE2E9] text-[13px] font-medium text-[#202B3A]">
                <th className="py-2.5 px-5">PO Number</th>
                <th className="py-2.5 px-3">Vendor</th>
                <th className="py-2.5 px-3">Items</th>
                <th className="py-2.5 px-3">Approvals</th>
                <th className="py-2.5 px-5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE2E9] text-[14px]">
              {data.purchaseOrders.slice(0, 15).map((po) => (
                <tr key={po.id}>
                  <td className="py-3 px-5 font-mono text-[#202B3A]">{po.poNumber}</td>
                  <td className="py-3 px-3 font-medium">{po.vendorName}</td>
                  <td className="py-3 px-3 text-[#202B3A] max-w-xs truncate">{po.itemsSummary}</td>
                  <td className="py-3 px-3 text-[#202B3A] max-w-xs truncate">{po.approvedBySummary}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums font-medium">{formatCurrency(po.totalAmount, po.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add Vendor'} size="md">
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Code</label>
              <input required value={code} onChange={(e) => setCode(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono" />
            </div>
            <div className="col-span-2">
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Vendor Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Category</label>
              <input required value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Rating (0–5)</label>
              <input type="number" step="0.1" min="0" max="5" value={rating} onChange={(e) => setRating(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Contact Name</label>
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Contact Email</label>
              <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
            </div>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-[14px] font-medium rounded-lg border border-[#DCE2E9]">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-[14px] font-medium rounded-lg bg-[#344B68] border border-[#344B68] text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]">
              {saving ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
