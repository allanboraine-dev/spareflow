'use client';

import React, { useMemo } from 'react';
import { AlertCircle, ArrowLeftRight, TrendingDown } from 'lucide-react';
import { formatZar } from '@/lib/transferEngine';
import { Branch, Tenant } from '@/types/spareflow';

interface DeadStockTabProps {
  tenant: Tenant;
  branchMap: Record<string, Branch>;
  onRedistribute: (sku: string) => void;
}

export function DeadStockTab({ tenant, branchMap, onRedistribute }: DeadStockTabProps) {
  const deadItems = useMemo(() => {
    const rows: {
      partId: string;
      sku: string;
      name: string;
      branchId: string;
      qty: number;
      daysIdle: number;
      tiedUpZar: number;
    }[] = [];

    for (const part of tenant.parts) {
      for (const branch of tenant.branches) {
        const s = part.stockByBranch[branch.id];
        if (!s || s.qty === 0) continue;
        if (s.lastMovementDaysAgo >= 60) {
          rows.push({
            partId: part.id,
            sku: part.sku,
            name: part.name,
            branchId: branch.id,
            qty: s.qty,
            daysIdle: s.lastMovementDaysAgo,
            tiedUpZar: s.qty * part.unitCostZar,
          });
        }
      }
    }

    return rows.sort((a, b) => b.tiedUpZar - a.tiedUpZar);
  }, [tenant]);

  const totalTiedUp = deadItems.reduce((sum, item) => sum + item.tiedUpZar, 0);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-600 text-xs font-semibold uppercase tracking-wider">
            <TrendingDown className="w-4 h-4" /> Cash Recovery &amp; Min/Max Tuning
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">Idle &amp; Dead Stock (60+ Days No Movement)</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Free up working capital by redistributing slow-moving parts to high-demand branches.
          </p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-right shrink-0">
          <div className="text-xs font-medium text-amber-700">Total Cash Tied Up</div>
          <div className="text-2xl font-bold text-amber-900">{formatZar(totalTiedUp)}</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-3.5 px-4">Part / SKU</th>
                <th className="py-3.5 px-4">Branch</th>
                <th className="py-3.5 px-4 text-center">Idle Qty</th>
                <th className="py-3.5 px-4 text-center">Days Idle</th>
                <th className="py-3.5 px-4 text-right">Tied-Up Cost</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {deadItems.map((item) => (
                <tr key={`${item.partId}-${item.branchId}`} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="font-mono text-xs text-slate-500">{item.sku}</div>
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    {branchMap[item.branchId]?.name} ({branchMap[item.branchId]?.code})
                  </td>
                  <td className="py-3.5 px-4 text-center font-semibold">{item.qty}</td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      <AlertCircle className="w-3.5 h-3.5" /> {item.daysIdle}d
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-slate-900">{formatZar(item.tiedUpZar)}</td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      onClick={() => onRedistribute(item.sku)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-orange-600 text-white text-xs font-semibold transition"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" /> Redistribute
                    </button>
                  </td>
                </tr>
              ))}
              {deadItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No dead stock (60+ days idle) detected across {tenant.name}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
