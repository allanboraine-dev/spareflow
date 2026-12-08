'use client';

import React, { useState } from 'react';
import { Upload, X, FileSpreadsheet, CheckCircle2, Download } from 'lucide-react';
import { Branch, PartSKU } from '@/types/spareflow';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: Branch[];
  onImportParts: (newOrUpdatedParts: PartSKU[]) => void;
}

const SAMPLE_CSV = `SKU,OEM,Name,Category,VehicleMakes,BranchCode,Qty,MinQty,MaxQty,UnitPriceZar
SAC-BRK-9901,1907542,Heavy Duty Brake Pad Set (Front),Braking,Scania|Volvo,DBN,0,8,18,1650
SAC-BRK-9901,1907542,Heavy Duty Brake Pad Set (Front),Braking,Scania|Volvo,CEN,28,10,20,1650
SAC-ALT-5520,0124655007,24V 110A Alternator Assembly,Electrical,Mercedes-Benz|MAN,BFN,1,4,10,4890
SAC-ALT-5520,0124655007,24V 110A Alternator Assembly,Electrical,Mercedes-Benz|MAN,ALR,14,4,8,4890`;

export function CsvImportModal({ isOpen, onClose, branches, onImportParts }: CsvImportModalProps) {
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result;
      if (typeof content === 'string') {
        setCsvText(content);
        setStatusMsg(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spareflow-sample-stock.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setStatusMsg('Please provide a header row and at least one data row.');
      return;
    }

    const branchByCode = Object.fromEntries(branches.map((b) => [b.code.toUpperCase(), b]));
    const partsMap = new Map<string, PartSKU>();

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      if (cols.length < 9) continue;
      const [sku, oem, name, categoryRaw, makesRaw, branchCode, qtyStr, minStr, maxStr, priceStr] = cols;
      const branch = branchByCode[branchCode.toUpperCase()];
      if (!branch) continue;

      const qty = Number(qtyStr) || 0;
      const minQty = Number(minStr) || 4;
      const maxQty = Number(maxStr) || 12;
      const unitPriceZar = Number(priceStr) || 1200;

      const existing = partsMap.get(sku);
      if (existing) {
        existing.stockByBranch[branch.id] = {
          branchId: branch.id,
          qty,
          minQty,
          maxQty,
          binLocation: 'CSV-IMP',
          lastMovementDaysAgo: 0,
        };
      } else {
        const stockByBranch: PartSKU['stockByBranch'] = {};
        for (const b of branches) {
          stockByBranch[b.id] = {
            branchId: b.id,
            qty: b.id === branch.id ? qty : 4,
            minQty,
            maxQty,
            binLocation: 'A-01-01',
            lastMovementDaysAgo: 2,
          };
        }
        partsMap.set(sku, {
          id: `csv-${sku}-${Date.now()}`,
          sku,
          oemNumber: oem,
          crossRefs: [],
          name,
          category: (['Braking', 'Drivetrain', 'Air Systems', 'Suspension', 'Engine', 'Lubricants', 'Electrical'].includes(categoryRaw)
            ? categoryRaw
            : 'Braking') as PartSKU['category'],
          vehicleMakes: makesRaw ? makesRaw.split('|').map((m) => m.trim()) : ['Scania'],
          unitCostZar: Math.round(unitPriceZar * 0.65),
          unitPriceZar,
          stockByBranch,
        });
      }
    }

    const imported = Array.from(partsMap.values());
    if (imported.length === 0) {
      setStatusMsg('No valid rows matched your branch codes. Check BranchCode (e.g. CEN, DBN, ALR).');
      return;
    }

    onImportParts(imported);
    setStatusMsg(`Successfully imported ${imported.length} SKU(s) into live inventory!`);
    setTimeout(() => {
      setStatusMsg(null);
      onClose();
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-orange-100 text-orange-600">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">CSV / Excel Stock Importer</h3>
              <p className="text-xs text-slate-500">Zero-IT onboarding: load any prospect&apos;s stock sheet in seconds</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4 text-slate-500" />
              Upload .CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 hover:text-orange-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download SAC Sample CSV
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Or paste CSV rows below (Branch codes: {branches.map((b) => b.code).join(', ')})
            </label>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={7}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-orange-500 focus:bg-white focus:outline-none"
            />
          </div>

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 shadow-sm"
          >
            Import &amp; Sync Stock
          </button>
        </div>
      </div>
    </div>
  );
}
