import React, { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Save } from 'lucide-react';
import { db } from '../lib/firebase.ts';
import { useWorkspace } from '../context/DataContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { PageHeader } from '../components/ui/Primitives.tsx';
import { DemoDataManagerCard } from '../components/settings/DemoDataManagerCard.tsx';

export function SystemSettingsPage({
  darkMode,
  toggleDarkMode,
}: {
  darkMode: boolean;
  toggleDarkMode: () => void;
}) {
  const { data, refresh } = useWorkspace();
  const { profile } = useAuth();
  const { notify } = useToast();
  const isAdmin = profile?.role === 'administrator';

  const [orgName, setOrgName] = useState(data.settings?.orgName || 'TechNova Solutions');
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'EUR' | 'GBP'>(data.settings?.currency || 'INR');
  const [slaHours, setSlaHours] = useState(String(data.settings?.slaDefaultHours || 48));
  const [autoEscalate, setAutoEscalate] = useState(data.settings?.autoEscalate ?? true);
  const [requireVendorVerification, setRequireVendorVerification] = useState(data.settings?.requireVendorVerification ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data.settings) {
      setOrgName(data.settings.orgName);
      setCurrency(data.settings.currency);
      setSlaHours(String(data.settings.slaDefaultHours));
      setAutoEscalate(data.settings.autoEscalate ?? true);
      setRequireVendorVerification(data.settings.requireVendorVerification ?? true);
    }
  }, [data.settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'org_settings', 'default'), {
        orgName: orgName.trim(),
        tagline: 'From Business Intent to Intelligent Execution.',
        currency,
        slaDefaultHours: Math.max(1, Number(slaHours) || 48),
        demoSeeded: data.settings?.demoSeeded ?? false,
        autoEscalate,
        requireVendorVerification,
        updatedAt: new Date().toISOString(),
      });
      notify({ title: 'Settings saved', type: 'success' });
      await refresh();
    } catch (err) {
      notify({ title: 'Failed to save settings', description: err instanceof Error ? err.message : '', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full">
      <PageHeader
        title="System Settings"
        description="Configure organisation defaults, workflow templates, theme preferences, and TechNova Solutions demonstration records."
      />

      <form onSubmit={handleSave} className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] p-6 space-y-5 mb-6">
        <h2 className="text-[15px] font-semibold">Organisation Profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Organisation Name</label>
            <input
              disabled={!isAdmin}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Default Currency</label>
            <select
              disabled={!isAdmin}
              value={currency}
              onChange={(e) => setCurrency(e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP')}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px]"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[#202B3A] mb-1">Default Workflow SLA (hours)</label>
            <input
              type="number"
              min="1"
              max="720"
              disabled={!isAdmin}
              value={slaHours}
              onChange={(e) => setSlaHours(e.target.value)}
              className="w-full rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] px-3 py-2 text-[15px] font-mono"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <label className="flex items-center gap-2.5 text-[14px] text-[#202B3A] cursor-pointer">
            <input type="checkbox" disabled={!isAdmin} checked={autoEscalate} onChange={(e) => setAutoEscalate(e.target.checked)} className="rounded accent-[#FFFFFF]" />
            Automatically flag tasks exceeding SLA targets as escalations (POL-007)
          </label>
          <label className="flex items-center gap-2.5 text-[14px] text-[#202B3A] cursor-pointer">
            <input type="checkbox" disabled={!isAdmin} checked={requireVendorVerification} onChange={(e) => setRequireVendorVerification(e.target.checked)} className="rounded accent-[#FFFFFF]" />
            Block purchase order issuance for unverified vendors (POL-004)
          </label>
          <label className="flex items-center gap-2.5 text-[14px] text-[#202B3A] cursor-pointer">
            <input type="checkbox" checked={darkMode} onChange={toggleDarkMode} className="rounded accent-[#FFFFFF]" />
            Enable warm dark mode interface
          </label>
        </div>

        {isAdmin && (
          <div className="pt-2 flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-[#344B68] border border-[#344B68] px-4 py-2 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#17263C] hover:border-[#17263C]">
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </form>

      {/* Workflow Templates */}
      <div className="rounded-xl border border-[#DCE2E9] bg-[#FFFFFF] overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-[#DCE2E9]">
          <h2 className="text-[15px] font-semibold">Workflow Templates ({data.templates.length})</h2>
        </div>
        <div className="divide-y divide-[#DCE2E9]">
          {data.templates.map((t) => (
            <div key={t.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-[14px]">
              <div>
                <p className="font-medium text-[#202B3A]">{t.name}</p>
                <p className="text-[#202B3A] mt-0.5">{t.description}</p>
              </div>
              <span className="font-mono text-[#202B3A] shrink-0">{t.stagesCount} stages · {t.slaHours}h</span>
            </div>
          ))}
        </div>
      </div>

      {/* Admin-Only Demo Data Manager */}
      {isAdmin && <DemoDataManagerCard />}
    </div>
  );
}
