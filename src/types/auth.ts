export type UserRole = 'owner' | 'branch_manager' | 'counter' | 'dispatch';

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  branchCode?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner / Admin',
  branch_manager: 'Branch Manager',
  counter: 'Counter Staff',
  dispatch: 'Warehouse / Dispatch',
};

export const ROLE_PERMISSIONS: Record<
  UserRole,
  {
    canRequestTransfer: boolean;
    canApproveTransfer: boolean;
    canDispatchReceive: boolean;
    canImportCsv: boolean;
    canManageBilling: boolean;
  }
> = {
  owner: {
    canRequestTransfer: true,
    canApproveTransfer: true,
    canDispatchReceive: true,
    canImportCsv: true,
    canManageBilling: true,
  },
  branch_manager: {
    canRequestTransfer: true,
    canApproveTransfer: true,
    canDispatchReceive: false,
    canImportCsv: false,
    canManageBilling: false,
  },
  counter: {
    canRequestTransfer: true,
    canApproveTransfer: false,
    canDispatchReceive: false,
    canImportCsv: false,
    canManageBilling: false,
  },
  dispatch: {
    canRequestTransfer: false,
    canApproveTransfer: false,
    canDispatchReceive: true,
    canImportCsv: false,
    canManageBilling: false,
  },
};
