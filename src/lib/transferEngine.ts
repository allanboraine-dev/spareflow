import { BranchStock, PartSKU, SmartTransferSuggestion, StockStatus, Tenant } from '@/types/spareflow';

export function getStockStatus(stock: BranchStock): StockStatus {
  if (stock.qty === 0 || stock.qty <= Math.floor(stock.minQty * 0.35)) {
    return 'critical';
  }
  if (stock.qty < stock.minQty) {
    return 'low_stock';
  }
  if (stock.qty > stock.maxQty) {
    return 'overstocked';
  }
  return 'in_stock';
}

// Simple regional distance heuristic (km) for demo ranking
const REGION_DISTANCE_KM: Record<string, Record<string, number>> = {
  Gauteng: { Gauteng: 45, 'North West': 120, Limpopo: 260, 'Free State': 390, 'KwaZulu-Natal': 570, 'Eastern Cape': 1050, 'Western Cape': 1400 },
  'North West': { Gauteng: 120, 'North West': 40, Limpopo: 320, 'Free State': 420, 'KwaZulu-Natal': 680, 'Eastern Cape': 1100, 'Western Cape': 1350 },
  Limpopo: { Gauteng: 260, 'North West': 320, Limpopo: 40, 'Free State': 650, 'KwaZulu-Natal': 820, 'Eastern Cape': 1300, 'Western Cape': 1650 },
  'Free State': { Gauteng: 390, 'North West': 420, Limpopo: 650, 'Free State': 40, 'KwaZulu-Natal': 630, 'Eastern Cape': 670, 'Western Cape': 1000 },
  'KwaZulu-Natal': { Gauteng: 570, 'North West': 680, Limpopo: 820, 'Free State': 630, 'KwaZulu-Natal': 40, 'Eastern Cape': 910, 'Western Cape': 1600 },
  'Eastern Cape': { Gauteng: 1050, 'North West': 1100, Limpopo: 1300, 'Free State': 670, 'KwaZulu-Natal': 910, 'Eastern Cape': 40, 'Western Cape': 750 },
  'Western Cape': { Gauteng: 1400, 'North West': 1350, Limpopo: 1650, 'Free State': 1000, 'KwaZulu-Natal': 1600, 'Eastern Cape': 750, 'Western Cape': 40 },
};

export function estimateDistanceKm(fromRegion: string, toRegion: string, sameBranch: boolean): number {
  if (sameBranch) return 0;
  return REGION_DISTANCE_KM[fromRegion]?.[toRegion] ?? 500;
}

export function generateSmartTransferSuggestions(tenant: Tenant): SmartTransferSuggestion[] {
  const suggestions: SmartTransferSuggestion[] = [];
  const branchMap = Object.fromEntries(tenant.branches.map((b) => [b.id, b]));

  for (const part of tenant.parts) {
    const needyBranches: { branchId: string; stock: BranchStock; status: StockStatus }[] = [];
    const donorBranches: { branchId: string; stock: BranchStock; excess: number }[] = [];

    for (const branch of tenant.branches) {
      const stock = part.stockByBranch[branch.id];
      if (!stock) continue;
      const status = getStockStatus(stock);
      if (status === 'critical' || status === 'low_stock') {
        needyBranches.push({ branchId: branch.id, stock, status });
      } else if (stock.qty > stock.minQty + 2) {
        // Excess above minQty (or above maxQty)
        const excess = stock.qty > stock.maxQty ? stock.qty - stock.maxQty : Math.floor((stock.qty - stock.minQty) * 0.6);
        if (excess > 0) {
          donorBranches.push({ branchId: branch.id, stock, excess });
        }
      }
    }

    for (const needy of needyBranches) {
      if (donorBranches.length === 0) continue;

      const toBranch = branchMap[needy.branchId];
      const neededQty = Math.max(1, needy.stock.maxQty - needy.stock.qty);

      // Rank donors by: 1) has enough excess, 2) shortest distance, 3) dead/slow-moving stock bonus
      const rankedDonors = [...donorBranches]
        .map((donor) => {
          const fromBranch = branchMap[donor.branchId];
          const distanceKm = estimateDistanceKm(fromBranch.region, toBranch.region, donor.branchId === needy.branchId);
          const deadStockBonus = donor.stock.lastMovementDaysAgo >= 60 ? 25 : 0;
          const urgencyScore = needy.stock.qty === 0 ? 50 : needy.status === 'critical' ? 35 : 15;
          const distancePenalty = distanceKm / 40;
          const score = Math.round(urgencyScore + deadStockBonus + Math.min(20, donor.excess * 2) - distancePenalty);
          return { donor, fromBranch, distanceKm, score };
        })
        .sort((a, b) => b.score - a.score);

      const best = rankedDonors[0];
      if (!best) continue;

      const suggestedQty = Math.min(neededQty, best.donor.excess);
      if (suggestedQty <= 0) continue;

      const urgency = needy.stock.qty === 0 ? 'vor' : needy.status === 'critical' ? 'high' : 'routine';
      const estimatedCourierZar = Math.round(180 + best.distanceKm * 0.65);

      const reason =
        best.donor.stock.lastMovementDaysAgo >= 60
          ? `Dead stock (${best.donor.stock.lastMovementDaysAgo}d idle) at ${best.fromBranch.code} can cover ${toBranch.code} shortage`
          : needy.stock.qty === 0
            ? `Stockout (0 units) at ${toBranch.code} — ${best.fromBranch.code} has ${best.donor.excess} excess units`
            : `Low stock (${needy.stock.qty}/${needy.stock.minQty}) at ${toBranch.code} — ${best.fromBranch.code} can replenish`;

      suggestions.push({
        id: `sug-${part.id}-${best.fromBranch.id}-${toBranch.id}`,
        partId: part.id,
        sku: part.sku,
        oemNumber: part.oemNumber,
        partName: part.name,
        fromBranchId: best.fromBranch.id,
        toBranchId: toBranch.id,
        suggestedQty,
        fromAvailableExcess: best.donor.excess,
        toCurrentQty: needy.stock.qty,
        toMinQty: needy.stock.minQty,
        urgency,
        estimatedDistanceKm: best.distanceKm,
        estimatedCourierZar,
        score: best.score,
        reason,
      });
    }
  }

  return suggestions.sort((a, b) => b.score - a.score);
}

export function formatZar(amount: number): string {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits: 0,
  }).format(amount);
}
