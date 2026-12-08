export type StockStatus = 'in_stock' | 'low_stock' | 'critical' | 'overstocked';

export type TransferStatus = 'requested' | 'approved' | 'dispatched' | 'received' | 'rejected';

export type TransferUrgency = 'vor' | 'high' | 'routine';

export interface Branch {
  id: string;
  name: string;
  code: string;
  region: string;
  city: string;
  isHub?: boolean;
  manager: string;
}

export interface BranchStock {
  branchId: string;
  qty: number;
  minQty: number;
  maxQty: number;
  binLocation: string;
  lastMovementDaysAgo: number;
}

export interface PartSKU {
  id: string;
  sku: string;
  oemNumber: string;
  crossRefs: string[];
  name: string;
  category: 'Braking' | 'Drivetrain' | 'Air Systems' | 'Suspension' | 'Engine' | 'Lubricants' | 'Electrical';
  vehicleMakes: string[];
  unitCostZar: number;
  unitPriceZar: number;
  stockByBranch: Record<string, BranchStock>;
}

export interface SmartTransferSuggestion {
  id: string;
  partId: string;
  sku: string;
  oemNumber: string;
  partName: string;
  fromBranchId: string;
  toBranchId: string;
  suggestedQty: number;
  fromAvailableExcess: number;
  toCurrentQty: number;
  toMinQty: number;
  urgency: TransferUrgency;
  estimatedDistanceKm: number;
  estimatedCourierZar: number;
  score: number;
  reason: string;
}

export interface TransferRecord {
  id: string;
  reference: string;
  partId: string;
  sku: string;
  oemNumber: string;
  partName: string;
  fromBranchId: string;
  toBranchId: string;
  qty: number;
  urgency: TransferUrgency;
  status: TransferStatus;
  requestedBy: string;
  requestedAt: string;
  approvedBy?: string;
  waybillNumber?: string;
  notes?: string;
}

export interface Tenant {
  id: string;
  name: string;
  shortName: string;
  industry: string;
  plan: 'Starter' | 'Growth' | 'Enterprise';
  accentColor: string;
  branches: Branch[];
  parts: PartSKU[];
  transfers: TransferRecord[];
}
