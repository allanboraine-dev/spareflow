'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  Package,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { INITIAL_TENANTS } from '@/data/mockTenants';
import {
  fetchAllTenantsFromSupabase,
  insertTransferInSupabase,
  updateTransferInSupabase,
  upsertPartsInSupabase,
} from '@/lib/supabaseService';
import { formatZar, generateSmartTransferSuggestions, getStockStatus } from '@/lib/transferEngine';
import { PartSKU, SmartTransferSuggestion, StockStatus, Tenant, TransferRecord } from '@/types/spareflow';
import { AppTabId, ROLE_LABELS, ROLE_PERMISSIONS, UserRole } from '@/types/auth';
import { CsvImportModal } from './CsvImportModal';
import { DeadStockTab } from './DeadStockTab';
import { IntegrationsBillingTab } from './IntegrationsBillingTab';

type TabId = AppTabId;

const STATUS_BADGE: Record<StockStatus, { label: string; className: string }> = {
  in_stock: { label: 'In Stock', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  low_stock: { label: 'Low Stock', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  critical: { label: 'Critical', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  overstocked: { label: 'Overstocked', className: 'bg-sky-50 text-sky-700 border-sky-200' },
};

const URGENCY_BADGE = {
  vor: { label: 'VOR / Breakdown', className: 'bg-rose-600 text-white' },
  high: { label: 'High Priority', className: 'bg-amber-500 text-white' },
  routine: { label: 'Routine Restock', className: 'bg-slate-200 text-slate-700' },
};

export function SpareFlowApp() {
  const [tenants, setTenants] = useState<Tenant[]>(INITIAL_TENANTS);
  const [activeTenantId, setActiveTenantId] = useState<string>(INITIAL_TENANTS[0].id);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StockStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [isCsvOpen, setIsCsvOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dbConnected, setDbConnected] = useState(false);
  const [activeWaybill, setActiveWaybill] = useState<TransferRecord | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('owner');
  const perms = ROLE_PERMISSIONS[userRole];

  useEffect(() => {
    fetchAllTenantsFromSupabase().then((remote) => {
      if (remote && remote.length > 0) {
        setTenants(remote);
        setDbConnected(true);
      }
    });
  }, []);

  const activeTenant = useMemo(
    () => tenants.find((t) => t.id === activeTenantId) ?? tenants[0],
    [tenants, activeTenantId]
  );

  const branchMap = useMemo(
    () => Object.fromEntries(activeTenant.branches.map((b) => [b.id, b])),
    [activeTenant.branches]
  );

  const suggestions = useMemo(() => generateSmartTransferSuggestions(activeTenant), [activeTenant]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  // KPI calculations
  const kpis = useMemo(() => {
    let criticalCount = 0;
    let lowCount = 0;
    let deadStockValue = 0;
    let totalUnits = 0;

    for (const part of activeTenant.parts) {
      for (const branch of activeTenant.branches) {
        const s = part.stockByBranch[branch.id];
        if (!s) continue;
        totalUnits += s.qty;
        const st = getStockStatus(s);
        if (st === 'critical') criticalCount++;
        if (st === 'low_stock') lowCount++;
        if (s.lastMovementDaysAgo >= 60 && s.qty > 0) {
          deadStockValue += s.qty * part.unitCostZar;
        }
      }
    }

    const pendingTransfers = activeTenant.transfers.filter(
      (t) => t.status === 'requested' || t.status === 'approved' || t.status === 'dispatched'
    ).length;

    return {
      totalSkus: activeTenant.parts.length,
      totalUnits,
      criticalCount,
      lowCount,
      deadStockValue,
      pendingTransfers,
      suggestionCount: suggestions.length,
    };
  }, [activeTenant, suggestions.length]);

  // Filtered parts for Stock Visibility
  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTenant.parts.filter((part) => {
      if (categoryFilter !== 'all' && part.category !== categoryFilter) return false;

      if (statusFilter !== 'all') {
        const hasStatus = activeTenant.branches.some((b) => {
          const s = part.stockByBranch[b.id];
          return s && getStockStatus(s) === statusFilter;
        });
        if (!hasStatus) return false;
      }

      if (!q) return true;
      return (
        part.sku.toLowerCase().includes(q) ||
        part.oemNumber.toLowerCase().includes(q) ||
        part.name.toLowerCase().includes(q) ||
        part.crossRefs.some((c) => c.toLowerCase().includes(q)) ||
        part.vehicleMakes.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [activeTenant, searchQuery, statusFilter, categoryFilter]);

  const handleRequestTransfer = (sug: SmartTransferSuggestion) => {
    const newTransfer: TransferRecord = {
      id: `tr-${Date.now()}`,
      reference: `SF-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      partId: sug.partId,
      sku: sug.sku,
      oemNumber: sug.oemNumber,
      partName: sug.partName,
      fromBranchId: sug.fromBranchId,
      toBranchId: sug.toBranchId,
      qty: sug.suggestedQty,
      urgency: sug.urgency,
      status: 'requested',
      requestedBy: `${branchMap[sug.toBranchId]?.manager ?? 'Branch Manager'} (${branchMap[sug.toBranchId]?.code})`,
      requestedAt: 'Just now',
      notes: sug.reason,
    };

    setTenants((prev) =>
      prev.map((t) => (t.id === activeTenant.id ? { ...t, transfers: [newTransfer, ...t.transfers] } : t))
    );
    void insertTransferInSupabase(activeTenant.id, newTransfer);
    showToast(`Transfer ${newTransfer.reference} requested (${sug.suggestedQty}x ${sug.sku})`);
    setActiveTab('workflow');
  };

  const handleAdvanceTransfer = (transferId: string, nextStatus: TransferRecord['status']) => {
    setTenants((prev) =>
      prev.map((t) => {
        if (t.id !== activeTenant.id) return t;
        const target = t.transfers.find((tr) => tr.id === transferId);
        if (!target) return t;

        let updatedParts = t.parts;
        if (nextStatus === 'received') {
          updatedParts = t.parts.map((p) => {
            if (p.id !== target.partId) return p;
            const fromStock = p.stockByBranch[target.fromBranchId];
            const toStock = p.stockByBranch[target.toBranchId];
            if (!fromStock || !toStock) return p;
            return {
              ...p,
              stockByBranch: {
                ...p.stockByBranch,
                [target.fromBranchId]: {
                  ...fromStock,
                  qty: Math.max(0, fromStock.qty - target.qty),
                  lastMovementDaysAgo: 0,
                },
                [target.toBranchId]: {
                  ...toStock,
                  qty: toStock.qty + target.qty,
                  lastMovementDaysAgo: 0,
                },
              },
            };
          });
        }

        let dispatchedRecord: TransferRecord | null = null;
        const updatedTransfers = t.transfers.map((tr) => {
          if (tr.id !== transferId) return tr;
          const updatedTr: TransferRecord = {
            ...tr,
            status: nextStatus,
            approvedBy: nextStatus === 'approved' ? `${branchMap[tr.fromBranchId]?.manager ?? 'Hub Manager'}` : tr.approvedBy,
            waybillNumber: nextStatus === 'dispatched' ? `TCG-${Math.floor(1000000 + Math.random() * 8999999)}` : tr.waybillNumber,
          };
          if (nextStatus === 'dispatched') {
            dispatchedRecord = updatedTr;
          }
          const stockUpdates =
            nextStatus === 'received'
              ? [
                  {
                    partId: tr.partId,
                    branchId: tr.fromBranchId,
                    qty: Math.max(0, (updatedParts.find((p) => p.id === tr.partId)?.stockByBranch[tr.fromBranchId]?.qty ?? 0)),
                  },
                  {
                    partId: tr.partId,
                    branchId: tr.toBranchId,
                    qty: updatedParts.find((p) => p.id === tr.partId)?.stockByBranch[tr.toBranchId]?.qty ?? 0,
                  },
                ]
              : undefined;
          void updateTransferInSupabase(updatedTr, stockUpdates);
          return updatedTr;
        });

        if (dispatchedRecord) {
          setActiveWaybill(dispatchedRecord);
        }

        return { ...t, parts: updatedParts, transfers: updatedTransfers };
      })
    );

    showToast(
      nextStatus === 'received'
        ? 'Transfer received! Branch stock levels updated in real time.'
        : `Transfer marked as ${nextStatus}.`
    );
  };

  const handleImportParts = (imported: PartSKU[]) => {
    setTenants((prev) =>
      prev.map((t) => {
        if (t.id !== activeTenant.id) return t;
        const existingMap = new Map(t.parts.map((p) => [p.sku, p]));
        for (const imp of imported) {
          existingMap.set(imp.sku, imp);
        }
        return { ...t, parts: Array.from(existingMap.values()) };
      })
    );
    void upsertPartsInSupabase(activeTenant.id, imported);
    showToast(`Imported ${imported.length} SKU(s) into ${activeTenant.name}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-0 sm:h-16 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-orange-600 flex items-center justify-center shadow-lg shadow-orange-600/30 shrink-0">
              <ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base sm:text-lg tracking-tight">SpareFlow</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/30">
                  SaaS
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">Stock Visibility &amp; Smart Inter-Branch Transfers</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            {/* Multi-Tenant Switcher */}
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 min-w-0">
              <Building2 className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <select
                value={activeTenant.id}
                onChange={(e) => {
                  setActiveTenantId(e.target.value);
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="bg-transparent text-xs sm:text-sm font-medium text-white focus:outline-none cursor-pointer truncate max-w-[140px] sm:max-w-none"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id} className="bg-slate-900 text-white">
                    {t.name} ({t.branches.length})
                  </option>
                ))}
              </select>
            </div>

            {/* Role Switcher (RBAC) */}
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <select
                value={userRole}
                onChange={(e) => {
                  const r = e.target.value as UserRole;
                  setUserRole(r);
                  const allowed = ROLE_PERMISSIONS[r].allowedTabs;
                  if (!allowed.includes(activeTab)) {
                    setActiveTab(allowed[0]);
                  }
                  showToast(`Switched role to ${ROLE_LABELS[r]}`);
                }}
                className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
              >
                {Object.entries(ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k} className="bg-slate-900 text-white">
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {perms.canImportCsv && (
              <button
                onClick={() => setIsCsvOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs sm:text-sm font-semibold text-white transition shadow-sm"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span className="hidden sm:inline">Import CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-slate-800/80">
          {[
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'inventory', label: 'Stock Visibility & OEM Search', icon: Package },
            { id: 'smart-transfers', label: `Smart Transfers (${suggestions.length})`, icon: Sparkles },
            { id: 'workflow', label: `Transfer Workflow (${activeTenant.transfers.length})`, icon: Truck },
            { id: 'dead-stock', label: 'Dead Stock', icon: TrendingDown },
            { id: 'settings', label: 'ERP, Alerts & Billing', icon: Settings },
          ]
            .filter((tab) => perms.allowedTabs.includes(tab.id as TabId))
            .map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabId)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition ${
                  active
                    ? 'border-orange-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-orange-400' : ''}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && perms.allowedTabs.includes('overview') && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{activeTenant.name}</h1>
                <p className="text-sm text-slate-500">{activeTenant.industry} • {activeTenant.branches.length} Active Branches</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
                <ShieldCheck className={`w-4 h-4 ${dbConnected ? 'text-emerald-600' : 'text-amber-500'}`} />
                <span>{dbConnected ? 'Supabase Live Sync Connected' : 'Local Demo Mode'}</span>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tracked SKUs / Units</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{kpis.totalSkus}</p>
                <p className="text-xs text-slate-500 mt-1">{kpis.totalUnits.toLocaleString()} total units across network</p>
              </div>
              <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
                <p className="text-xs font-medium text-rose-600 uppercase tracking-wider">Critical / Stockouts</p>
                <p className="text-3xl font-bold text-rose-600 mt-1">{kpis.criticalCount}</p>
                <p className="text-xs text-slate-500 mt-1">+{kpis.lowCount} low-stock branch alerts</p>
              </div>
              <div className="bg-white rounded-2xl border border-orange-200 p-5 shadow-sm">
                <p className="text-xs font-medium text-orange-600 uppercase tracking-wider">Smart Transfer Matches</p>
                <p className="text-3xl font-bold text-orange-600 mt-1">{kpis.suggestionCount}</p>
                <p className="text-xs text-slate-500 mt-1">{kpis.pendingTransfers} active transfers in transit</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Idle / Dead Stock (60d+)</p>
                <p className="text-3xl font-bold text-slate-900 mt-1">{formatZar(kpis.deadStockValue)}</p>
                <p className="text-xs text-slate-500 mt-1">Available to redistribute</p>
              </div>
            </div>

            {/* Urgent VOR Suggestions Preview */}
            {/* Mobile Card View for Inventory */}
            <div className="md:hidden space-y-3">
              {filteredParts.map((part) => (
                <div key={part.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                  <div>
                    <div className="font-semibold text-slate-900 text-sm">{part.name}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="font-mono text-xs bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">{part.sku}</span>
                      <span className="text-xs text-slate-500">OEM: {part.oemNumber}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{part.vehicleMakes.join(', ')}</div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                    {activeTenant.branches.map((b) => {
                      const s = part.stockByBranch[b.id];
                      if (!s) return null;
                      const st = getStockStatus(s);
                      const badge = STATUS_BADGE[st];
                      return (
                        <div key={b.id} className={`flex flex-col items-center p-1.5 rounded-lg border text-center ${badge.className}`}>
                          <span className="text-[10px] font-bold">{b.code}</span>
                          <span className="text-sm font-bold leading-tight">{s.qty}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {filteredParts.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 py-10 text-center text-sm text-slate-500">
                  No parts matched your search.
                </div>
              )}
            </div>

            {/* Desktop Table View for Inventory */}
            <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-600" />
                  <h2 className="font-semibold text-slate-900">Top Urgent Transfer Opportunities</h2>
                </div>
                <button
                  onClick={() => setActiveTab('smart-transfers')}
                  className="text-sm font-medium text-orange-600 hover:text-orange-700 inline-flex items-center gap-1"
                >
                  View all {suggestions.length} <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {suggestions.slice(0, 4).map((sug) => (
                  <div key={sug.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${URGENCY_BADGE[sug.urgency].className}`}>
                          {URGENCY_BADGE[sug.urgency].label}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-700">{sug.sku}</span>
                        <span className="text-sm font-medium text-slate-900">{sug.partName}</span>
                      </div>
                      <p className="text-xs text-slate-500">{sug.reason}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-semibold text-slate-900">
                          {branchMap[sug.fromBranchId]?.code} → {branchMap[sug.toBranchId]?.code} ({sug.suggestedQty}x)
                        </p>
                        <p className="text-xs text-slate-500">~{sug.estimatedDistanceKm} km • {formatZar(sug.estimatedCourierZar)}</p>
                      </div>
                      <button
                        onClick={() => handleRequestTransfer(sug)}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-orange-600 text-white text-xs font-semibold transition"
                      >
                        Request
                      </button>
                    </div>
                  </div>
                ))}
                {suggestions.length === 0 && (
                  <div className="px-6 py-8 text-center text-sm text-slate-500">
                    All branches are balanced—no urgent transfers needed right now.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* INVENTORY & OEM SEARCH TAB */}
        {activeTab === 'inventory' && perms.allowedTabs.includes('inventory') && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by SKU, OEM number (e.g. 1756280), Cross-Ref (WAB-, SACHS-), or Truck Make (Scania, Volvo)..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-orange-500 focus:outline-none"
              >
                <option value="all">All Categories</option>
                <option value="Braking">Braking</option>
                <option value="Drivetrain">Drivetrain</option>
                <option value="Air Systems">Air Systems</option>
                <option value="Suspension">Suspension</option>
                <option value="Engine">Engine</option>
                <option value="Lubricants">Lubricants</option>
                <option value="Electrical">Electrical</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | StockStatus)}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-orange-500 focus:outline-none"
              >
                <option value="all">All Stock Statuses</option>
                <option value="critical">Has Critical / Stockout</option>
                <option value="low_stock">Has Low Stock</option>
                <option value="overstocked">Has Overstocked</option>
              </select>
            </div>

            {/* Mobile Card View for Inventory */}
            <div className="md:hidden space-y-3">
              {filteredParts.map((part) => (
                <div key={part.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                  <div>
                    <div className="font-semibold text-slate-900 text-sm">{part.name}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="font-mono text-xs bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">{part.sku}</span>
                      <span className="text-xs text-slate-500">OEM: {part.oemNumber}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{part.vehicleMakes.join(', ')}</div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                    {activeTenant.branches.map((b) => {
                      const s = part.stockByBranch[b.id];
                      if (!s) return null;
                      const st = getStockStatus(s);
                      const badge = STATUS_BADGE[st];
                      return (
                        <div key={b.id} className={`flex flex-col items-center p-1.5 rounded-lg border text-center ${badge.className}`}>
                          <span className="text-[10px] font-bold">{b.code}</span>
                          <span className="text-sm font-bold leading-tight">{s.qty}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {filteredParts.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 py-10 text-center text-sm text-slate-500">
                  No parts matched your search.
                </div>
              )}
            </div>

            {/* Desktop Table View for Inventory */}
            <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      <th className="py-3.5 px-4">Part / OEM / Cross-Ref</th>
                      <th className="py-3.5 px-3">Makes</th>
                      {activeTenant.branches.map((b) => (
                        <th key={b.id} className="py-3.5 px-3 text-center" title={b.name}>
                          <div>{b.code}</div>
                          <div className="text-[10px] font-normal text-slate-400">{b.city}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredParts.map((part) => (
                      <tr key={part.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 min-w-[260px]">
                          <div className="font-semibold text-slate-900">{part.name}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="font-mono text-xs bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">{part.sku}</span>
                            <span className="text-xs text-slate-500">OEM: {part.oemNumber}</span>
                          </div>
                          {part.crossRefs.length > 0 && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Cross-refs: {part.crossRefs.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600 min-w-[120px]">
                          {part.vehicleMakes.join(', ')}
                        </td>
                        {activeTenant.branches.map((b) => {
                          const s = part.stockByBranch[b.id];
                          if (!s) {
                            return <td key={b.id} className="py-3.5 px-3 text-center text-slate-300">—</td>;
                          }
                          const st = getStockStatus(s);
                          const badge = STATUS_BADGE[st];
                          return (
                            <td key={b.id} className="py-3.5 px-2 text-center">
                              <div className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${badge.className}`}>
                                <span>{s.qty}</span>
                                <span className="text-[9px] font-normal opacity-80">min {s.minQty}</span>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredParts.length === 0 && (
                <div className="py-12 text-center text-sm text-slate-500">
                  No parts matched your search. Try searching &quot;Scania&quot;, &quot;1756280&quot;, or &quot;WAB-&quot;.
                </div>
              )}
            </div>
          </div>
        )}

        {/* SMART TRANSFERS TAB */}
        {activeTab === 'smart-transfers' && perms.allowedTabs.includes('smart-transfers') && (
          <div className="space-y-4">
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-orange-400 text-xs font-semibold uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" /> Smart Transfer Engine
                </div>
                <h2 className="text-xl font-bold mt-1">Automated Inter-Branch Rebalancing</h2>
                <p className="text-sm text-slate-300 mt-0.5">
                  Matches branch stockouts with nearest excess or slow-moving stock to prevent lost sales.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-2xl font-bold">{suggestions.length}</div>
                <div className="text-xs text-slate-400">Active Recommendations</div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {suggestions.map((sug) => (
                <div key={sug.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${URGENCY_BADGE[sug.urgency].className}`}>
                        {URGENCY_BADGE[sug.urgency].label}
                      </span>
                      <span className="font-mono text-xs font-semibold bg-slate-100 px-2 py-0.5 rounded text-slate-700">{sug.sku}</span>
                      <span className="text-xs text-slate-500">OEM: {sug.oemNumber}</span>
                    </div>
                    <h3 className="font-semibold text-slate-900 text-base">{sug.partName}</h3>
                    <p className="text-sm text-slate-600">{sug.reason}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 lg:gap-6 shrink-0">
                    <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
                      <div>
                        <div className="text-[10px] uppercase text-slate-400 font-semibold">From</div>
                        <div className="font-bold text-slate-900">{branchMap[sug.fromBranchId]?.code}</div>
                      </div>
                      <ArrowLeftRight className="w-4 h-4 text-orange-500" />
                      <div>
                        <div className="text-[10px] uppercase text-slate-400 font-semibold">To</div>
                        <div className="font-bold text-rose-600">{branchMap[sug.toBranchId]?.code}</div>
                      </div>
                      <div className="pl-3 border-l border-slate-200">
                        <div className="text-[10px] uppercase text-slate-400 font-semibold">Qty</div>
                        <div className="font-bold text-slate-900">{sug.suggestedQty} units</div>
                      </div>
                    </div>

                    <div className="text-right min-w-[110px]">
                      <div className="text-xs text-slate-500">Est. Courier</div>
                      <div className="font-semibold text-slate-900">{formatZar(sug.estimatedCourierZar)}</div>
                      <div className="text-[11px] text-slate-400">~{sug.estimatedDistanceKm} km</div>
                    </div>

                    {perms.canRequestTransfer && (
                      <button
                        onClick={() => handleRequestTransfer(sug)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition"
                      >
                        <Send className="w-4 h-4" />
                        Request Transfer
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TRANSFER WORKFLOW TAB */}
        {activeTab === 'workflow' && perms.allowedTabs.includes('workflow') && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Transfer Requests &amp; Dispatch Audit</h2>
                <p className="text-sm text-slate-500">Approve, dispatch with waybill, and receive stock in real time</p>
              </div>
            </div>

            <div className="space-y-3">
              {activeTenant.transfers.map((tr) => (
                <div key={tr.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{tr.reference}</span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${URGENCY_BADGE[tr.urgency].className}`}>
                        {URGENCY_BADGE[tr.urgency].label}
                      </span>
                      <span className="text-xs font-semibold uppercase px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {tr.status}
                      </span>
                      {tr.waybillNumber && (
                        <button
                          type="button"
                          onClick={() => setActiveWaybill(tr)}
                          className="text-xs font-mono text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2 py-0.5 rounded underline-offset-2 hover:underline"
                        >
                          Waybill: {tr.waybillNumber}
                        </button>
                      )}
                    </div>
                    <div className="font-semibold text-slate-900">
                      {tr.qty}x {tr.partName} <span className="font-mono text-xs text-slate-500">({tr.sku})</span>
                    </div>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                      <span>Route: <strong>{branchMap[tr.fromBranchId]?.name}</strong> → <strong>{branchMap[tr.toBranchId]?.name}</strong></span>
                      <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {tr.requestedAt}</span>
                      <span>By: {tr.requestedBy}</span>
                    </div>
                    {tr.notes && <p className="text-xs text-slate-500 italic">&quot;{tr.notes}&quot;</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {tr.status === 'requested' && perms.canApproveTransfer && (
                      <>
                        <button
                          onClick={() => handleAdvanceTransfer(tr.id, 'approved')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleAdvanceTransfer(tr.id, 'rejected')}
                          className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {tr.status === 'approved' && perms.canDispatchReceive && (
                      <button
                        onClick={() => handleAdvanceTransfer(tr.id, 'dispatched')}
                        className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                      >
                        Dispatch &amp; Generate Waybill
                      </button>
                    )}
                    {tr.status === 'dispatched' && perms.canDispatchReceive && (
                      <button
                        onClick={() => handleAdvanceTransfer(tr.id, 'received')}
                        className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
                      >
                        Confirm Receipt (Update Stock)
                      </button>
                    )}
                    {tr.status === 'received' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                        <CheckCircle2 className="w-4 h-4" /> Completed
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {activeTenant.transfers.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  No transfer requests yet. Go to <strong>Smart Transfers</strong> to create one.
                </div>
              )}
            </div>
          </div>
        )}
        {/* DEAD STOCK TAB */}
        {activeTab === 'dead-stock' && perms.allowedTabs.includes('dead-stock') && (
          <DeadStockTab
            tenant={activeTenant}
            branchMap={branchMap}
            onRedistribute={(sku) => {
              setSearchQuery(sku);
              setActiveTab('smart-transfers');
              showToast(`Showing smart transfer options for ${sku}`);
            }}
          />
        )}

        {/* ERP, ALERTS & BILLING TAB */}
        {activeTab === 'settings' && perms.allowedTabs.includes('settings') && (
          <IntegrationsBillingTab
            tenant={activeTenant}
            canManageBilling={perms.canManageBilling}
            onTriggerToast={showToast}
            onCreateWorkspace={(name, shortName, industry) => {
              const newId = `${shortName.toLowerCase()}-${Date.now()}`;
              const newTenant: Tenant = {
                id: newId,
                name,
                shortName,
                industry,
                plan: 'Starter',
                accentColor: '#ea580c',
                branches: [
                  { id: `${newId}-hq`, name: `${shortName} HQ`, code: 'HQ', region: 'Gauteng', city: 'Johannesburg', isHub: true, manager: 'Branch Manager' },
                  { id: `${newId}-b2`, name: `${shortName} Durban`, code: 'DBN', region: 'KwaZulu-Natal', city: 'Durban', manager: 'Branch Manager' },
                ],
                parts: [],
                transfers: [],
              };
              setTenants((prev) => [...prev, newTenant]);
              setActiveTenantId(newId);
              setActiveTab('overview');
              showToast(`Created 14-day trial workspace for ${name}!`);
            }}
          />
        )}
      </main>

      <CsvImportModal
        isOpen={isCsvOpen}
        onClose={() => setIsCsvOpen(false)}
        branches={activeTenant.branches}
        onImportParts={handleImportParts}
      />

      {activeWaybill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-orange-400 font-semibold">SpareFlow Dispatch Waybill</div>
                <div className="text-lg font-bold font-mono">{activeWaybill.waybillNumber}</div>
              </div>
              <button
                onClick={() => setActiveWaybill(null)}
                className="text-slate-400 hover:text-white text-sm font-medium"
              >
                Close
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="flex justify-between border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs text-slate-400 uppercase">Transfer Ref</div>
                  <div className="font-mono font-semibold text-slate-900">{activeWaybill.reference}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400 uppercase">Company</div>
                  <div className="font-semibold text-slate-900">{activeTenant.name}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold">From Branch</div>
                  <div className="font-semibold text-slate-900">{branchMap[activeWaybill.fromBranchId]?.name}</div>
                  <div className="text-xs text-slate-500">{branchMap[activeWaybill.fromBranchId]?.city}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 uppercase font-semibold">To Branch</div>
                  <div className="font-semibold text-slate-900">{branchMap[activeWaybill.toBranchId]?.name}</div>
                  <div className="text-xs text-slate-500">{branchMap[activeWaybill.toBranchId]?.city}</div>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400 uppercase font-semibold mb-1">Item Details</div>
                <div className="font-semibold text-slate-900">{activeWaybill.qty}x {activeWaybill.partName}</div>
                <div className="text-xs font-mono text-slate-500 mt-0.5">SKU: {activeWaybill.sku} • OEM: {activeWaybill.oemNumber}</div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                >
                  Print Waybill
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWaybill(null)}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
