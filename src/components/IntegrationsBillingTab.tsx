'use client';

import React, { useState } from 'react';
import { Bell, CheckCircle2, CreditCard, Plus, RefreshCw, Server, Smartphone } from 'lucide-react';
import { Tenant } from '@/types/spareflow';

interface IntegrationsBillingTabProps {
  tenant: Tenant;
  canManageBilling: boolean;
  onTriggerToast: (msg: string) => void;
  onCreateWorkspace: (name: string, shortName: string, industry: string) => void;
}

const ERP_CONNECTORS = [
  { id: 'sage', name: 'Sage 200 / Evolution', status: 'Connected', syncInterval: 'Every 10 mins' },
  { id: 'pastel', name: 'Sage Pastel Partner', status: 'Available', syncInterval: 'CSV / ODBC Agent' },
  { id: 'kerridge', name: 'Kerridge Commercial (K8)', status: 'Available', syncInterval: 'REST API / Webhook' },
  { id: 'sap', name: 'SAP Business One', status: 'Available', syncInterval: 'Service Layer API' },
];

export function IntegrationsBillingTab({
  tenant,
  canManageBilling,
  onTriggerToast,
  onCreateWorkspace,
}: IntegrationsBillingTabProps) {
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [newBizName, setNewBizName] = useState('');
  const [newBizShort, setNewBizShort] = useState('');
  const [newBizIndustry, setNewBizIndustry] = useState('Commercial & Auto Parts');

  const handleRunSync = () => {
    setSyncing(true);
    setTimeout(() => {
      setSyncing(false);
      onTriggerToast(`ERP sync completed for ${tenant.name} (${tenant.branches.length} branches up to date).`);
    }, 900);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizName.trim() || !newBizShort.trim()) return;
    onCreateWorkspace(newBizName.trim(), newBizShort.trim().toUpperCase(), newBizIndustry.trim());
    setNewBizName('');
    setNewBizShort('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* ERP / POS Sync */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-sky-50 text-sky-600">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Automated ERP / POS Sync</h3>
              <p className="text-xs text-slate-500">Two-way stock &amp; transfer journal connectors</p>
            </div>
          </div>
          <button
            onClick={handleRunSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-orange-600 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Run Sync Now'}
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {ERP_CONNECTORS.map((erp) => (
            <div key={erp.id} className="px-4 py-3 flex items-center justify-between bg-white">
              <div>
                <div className="font-medium text-sm text-slate-900">{erp.name}</div>
                <div className="text-xs text-slate-500">{erp.syncInterval}</div>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                  erp.status === 'Connected'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {erp.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* WhatsApp & Email Alerts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Automated WhatsApp &amp; Email Alerts</h3>
            <p className="text-xs text-slate-500">Instant notifications for VOR breakdowns &amp; dispatches</p>
          </div>
        </div>

        <div className="space-y-3">
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div>
              <div className="text-sm font-medium text-slate-900">WhatsApp Business Alerts</div>
              <div className="text-xs text-slate-500">Notify branch managers on VOR requests &amp; waybills</div>
            </div>
            <input
              type="checkbox"
              checked={whatsappEnabled}
              onChange={(e) => setWhatsappEnabled(e.target.checked)}
              className="w-4 h-4 accent-orange-600"
            />
          </label>
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
            <div>
              <div className="text-sm font-medium text-slate-900">Daily Email Stockout Digest</div>
              <div className="text-xs text-slate-500">07:00 AM summary of critical &amp; dead stock</div>
            </div>
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
              className="w-4 h-4 accent-orange-600"
            />
          </label>
        </div>

        <button
          onClick={() => onTriggerToast('Test WhatsApp VOR alert sent to Centurion & Durban branch managers!')}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition"
        >
          <Bell className="w-4 h-4" /> Send Test WhatsApp Alert
        </button>
      </div>

      {/* Subscription & Billing */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-orange-50 text-orange-600">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Subscription &amp; Plan</h3>
            <p className="text-xs text-slate-500">Per-branch SaaS billing for {tenant.name}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs uppercase font-semibold text-slate-500">Current Plan</div>
            <div className="text-lg font-bold text-slate-900">{tenant.plan} Tier</div>
            <div className="text-xs text-slate-500">{tenant.branches.length} active branches</div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5" /> Active
          </span>
        </div>

        {!canManageBilling && (
          <p className="text-xs text-amber-600">Switch role to Owner / Admin to modify billing or create workspaces.</p>
        )}
      </div>

      {/* Self-Serve New Client Workspace */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Onboard New Parts Business</h3>
            <p className="text-xs text-slate-500">Spin up a 14-day trial workspace during a live sales demo</p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <input
              type="text"
              value={newBizName}
              onChange={(e) => setNewBizName(e.target.value)}
              placeholder="Business Name (e.g. TruckZone)"
              className="col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-orange-500 focus:outline-none"
            />
            <input
              type="text"
              value={newBizShort}
              onChange={(e) => setNewBizShort(e.target.value)}
              placeholder="Code (e.g. TZ)"
              maxLength={6}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm uppercase focus:border-orange-500 focus:outline-none"
            />
          </div>
          <input
            type="text"
            value={newBizIndustry}
            onChange={(e) => setNewBizIndustry(e.target.value)}
            placeholder="Industry"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-orange-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!canManageBilling || !newBizName.trim() || !newBizShort.trim()}
            className="w-full px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold disabled:opacity-50 transition"
          >
            Create Trial Workspace
          </button>
        </form>
      </div>
    </div>
  );
}
