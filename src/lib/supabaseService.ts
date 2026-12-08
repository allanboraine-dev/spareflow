import { supabase } from './supabaseClient';
import { Branch, BranchStock, PartSKU, Tenant, TransferRecord } from '@/types/spareflow';

export async function fetchAllTenantsFromSupabase(): Promise<Tenant[] | null> {
  if (!supabase) return null;

  const [tenantsRes, branchesRes, partsRes, stockRes, transfersRes] = await Promise.all([
    supabase.from('tenants').select('*').order('name'),
    supabase.from('branches').select('*'),
    supabase.from('parts').select('*'),
    supabase.from('branch_stock').select('*'),
    supabase.from('transfers').select('*').order('created_at', { ascending: false }),
  ]);

  if (tenantsRes.error || !tenantsRes.data || tenantsRes.data.length === 0) {
    return null;
  }

  const branchesByTenant = new Map<string, Branch[]>();
  for (const b of branchesRes.data ?? []) {
    const list = branchesByTenant.get(b.tenant_id) ?? [];
    list.push({
      id: b.id,
      name: b.name,
      code: b.code,
      region: b.region,
      city: b.city,
      isHub: b.is_hub,
      manager: b.manager,
    });
    branchesByTenant.set(b.tenant_id, list);
  }

  const stockByPart = new Map<string, Record<string, BranchStock>>();
  for (const s of stockRes.data ?? []) {
    const map = stockByPart.get(s.part_id) ?? {};
    map[s.branch_id] = {
      branchId: s.branch_id,
      qty: s.qty,
      minQty: s.min_qty,
      maxQty: s.max_qty,
      binLocation: s.bin_location,
      lastMovementDaysAgo: s.last_movement_days_ago,
    };
    stockByPart.set(s.part_id, map);
  }

  const partsByTenant = new Map<string, PartSKU[]>();
  for (const p of partsRes.data ?? []) {
    const list = partsByTenant.get(p.tenant_id) ?? [];
    list.push({
      id: p.id,
      sku: p.sku,
      oemNumber: p.oem_number,
      crossRefs: p.cross_refs ?? [],
      name: p.name,
      category: p.category,
      vehicleMakes: p.vehicle_makes ?? [],
      unitCostZar: p.unit_cost_zar,
      unitPriceZar: p.unit_price_zar,
      stockByBranch: stockByPart.get(p.id) ?? {},
    });
    partsByTenant.set(p.tenant_id, list);
  }

  const transfersByTenant = new Map<string, TransferRecord[]>();
  for (const tr of transfersRes.data ?? []) {
    const list = transfersByTenant.get(tr.tenant_id) ?? [];
    list.push({
      id: tr.id,
      reference: tr.reference,
      partId: tr.part_id,
      sku: tr.sku,
      oemNumber: tr.oem_number,
      partName: tr.part_name,
      fromBranchId: tr.from_branch_id,
      toBranchId: tr.to_branch_id,
      qty: tr.qty,
      urgency: tr.urgency,
      status: tr.status,
      requestedBy: tr.requested_by,
      requestedAt: tr.requested_at,
      approvedBy: tr.approved_by ?? undefined,
      waybillNumber: tr.waybill_number ?? undefined,
      notes: tr.notes ?? undefined,
    });
    transfersByTenant.set(tr.tenant_id, list);
  }

  return tenantsRes.data.map((t) => ({
    id: t.id,
    name: t.name,
    shortName: t.short_name,
    industry: t.industry,
    plan: t.plan,
    accentColor: t.accent_color,
    branches: branchesByTenant.get(t.id) ?? [],
    parts: partsByTenant.get(t.id) ?? [],
    transfers: transfersByTenant.get(t.id) ?? [],
  }));
}

export async function insertTransferInSupabase(tenantId: string, tr: TransferRecord) {
  if (!supabase) return;
  await supabase.from('transfers').insert({
    id: tr.id,
    tenant_id: tenantId,
    reference: tr.reference,
    part_id: tr.partId,
    sku: tr.sku,
    oem_number: tr.oemNumber,
    part_name: tr.partName,
    from_branch_id: tr.fromBranchId,
    to_branch_id: tr.toBranchId,
    qty: tr.qty,
    urgency: tr.urgency,
    status: tr.status,
    requested_by: tr.requestedBy,
    requested_at: tr.requestedAt,
    approved_by: tr.approvedBy ?? null,
    waybill_number: tr.waybillNumber ?? null,
    notes: tr.notes ?? null,
  });
}

export async function updateTransferInSupabase(
  tr: TransferRecord,
  stockUpdates?: { partId: string; branchId: string; qty: number }[]
) {
  if (!supabase) return;
  await supabase
    .from('transfers')
    .update({
      status: tr.status,
      approved_by: tr.approvedBy ?? null,
      waybill_number: tr.waybillNumber ?? null,
    })
    .eq('id', tr.id);

  if (stockUpdates) {
    for (const u of stockUpdates) {
      await supabase
        .from('branch_stock')
        .update({ qty: u.qty, last_movement_days_ago: 0 })
        .eq('part_id', u.partId)
        .eq('branch_id', u.branchId);
    }
  }
}

export async function upsertPartsInSupabase(tenantId: string, parts: PartSKU[]) {
  if (!supabase) return;
  for (const p of parts) {
    await supabase.from('parts').upsert({
      id: p.id,
      tenant_id: tenantId,
      sku: p.sku,
      oem_number: p.oemNumber,
      cross_refs: p.crossRefs,
      name: p.name,
      category: p.category,
      vehicle_makes: p.vehicleMakes,
      unit_cost_zar: p.unitCostZar,
      unit_price_zar: p.unitPriceZar,
    });
    const stockRows = Object.values(p.stockByBranch).map((s) => ({
      part_id: p.id,
      branch_id: s.branchId,
      qty: s.qty,
      min_qty: s.minQty,
      max_qty: s.maxQty,
      bin_location: s.binLocation,
      last_movement_days_ago: s.lastMovementDaysAgo,
    }));
    if (stockRows.length > 0) {
      await supabase.from('branch_stock').upsert(stockRows);
    }
  }
}
