import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getWorkspaceSnapshotApi,
  loadDemoDataApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  getApiErrorMessage,
} from '../lib/apiClient.ts';
import { buildLocalWorkspaceSnapshot } from '../lib/localWorkspaceSnapshot.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';
import type {
  AppNotification,
  Approval,
  Bottleneck,
  BusinessRequest,
  Department,
  ExecutionLog,
  OrgSettings,
  Policy,
  PolicyEvaluation,
  PolicyVersion,
  PurchaseOrder,
  Recommendation,
  UserDirectoryEntry,
  UserProfile,
  Vendor,
  VendorQuotation,
  Workflow,
  WorkflowTask,
  WorkflowTemplate,
} from '../types/domain.ts';

export interface WorkspaceData {
  settings: OrgSettings | null;
  departments: Department[];
  policies: Policy[];
  policyVersions: PolicyVersion[];
  policyEvaluations: PolicyEvaluation[];
  vendors: Vendor[];
  quotations: VendorQuotation[];
  requests: BusinessRequest[];
  workflows: Workflow[];
  workflowTasks: WorkflowTask[];
  approvals: Approval[];
  purchaseOrders: PurchaseOrder[];
  notifications: AppNotification[];
  executionLogs: ExecutionLog[];
  bottlenecks: Bottleneck[];
  recommendations: Recommendation[];
  templates: WorkflowTemplate[];
  directory: UserDirectoryEntry[];
  usersPrivate: UserProfile[];
}

const EMPTY_DATA: WorkspaceData = {
  settings: null,
  departments: [],
  policies: [],
  policyVersions: [],
  policyEvaluations: [],
  vendors: [],
  quotations: [],
  requests: [],
  workflows: [],
  workflowTasks: [],
  approvals: [],
  purchaseOrders: [],
  notifications: [],
  executionLogs: [],
  bottlenecks: [],
  recommendations: [],
  templates: [],
  directory: [],
  usersPrivate: [],
};

interface DataContextValue {
  data: WorkspaceData;
  loading: boolean;
  error: string | null;
  seeding: boolean;
  isLocalSnapshot: boolean;
  selectedOrg: string;
  setSelectedOrg: (org: string) => void;
  refresh: () => Promise<void>;
  initializeDemoData: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile, isDemoMode, authReady } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLocalSnapshot, setIsLocalSnapshot] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState('TechNova Solutions');

  const refresh = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);

    try {
      const snapshot = (await getWorkspaceSnapshotApi()) as WorkspaceData;
      setData(snapshot);
      setIsLocalSnapshot(false);
      if (snapshot.settings?.orgName) {
        setSelectedOrg(snapshot.settings.orgName);
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to load workspace records from database.');
      setError(msg);
      const localSnap = buildLocalWorkspaceSnapshot(profile);
      setData(localSnap);
      setIsLocalSnapshot(true);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (authReady && profile) {
      refresh();
    } else if (authReady && !profile) {
      setData(EMPTY_DATA);
      setIsLocalSnapshot(false);
    }
  }, [authReady, profile, refresh]);

  const initializeDemoData = async () => {
    if (!profile) return;
    if (profile.role !== 'administrator' || isDemoMode) {
      notify({
        title: 'Administrator access required',
        description: 'Only a signed-in non-demo Administrator can load demo dataset records.',
        type: 'error',
      });
      return;
    }
    setSeeding(true);
    try {
      const result = await loadDemoDataApi();
      const totalUpserted = Object.values(result.upserted).reduce((sum, n) => sum + n, 0);
      notify({
        title: 'TechNova Demo Dataset loaded',
        description: `Synchronized ${totalUpserted} record(s) across ${Object.keys(result.upserted).length} tables.`,
        type: 'success',
      });
      await refresh();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Seeding failed.');
      notify({ title: 'Could not load demo dataset', description: msg, type: 'error' });
    } finally {
      setSeeding(false);
    }
  };

  const markNotificationRead = async (id: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    if (!isDemoMode) {
      try {
        await markNotificationReadApi(id);
      } catch {
        // Ignore read-only errors
      }
    }
  };

  const markAllNotificationsRead = async () => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    if (!isDemoMode) {
      try {
        await markAllNotificationsReadApi();
      } catch {
        // Ignore read-only errors
      }
    }
  };

  return (
    <DataContext.Provider
      value={{
        data,
        loading,
        error,
        seeding,
        isLocalSnapshot,
        selectedOrg,
        setSelectedOrg,
        refresh,
        initializeDemoData,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useWorkspace must be used within DataProvider');
  return ctx;
}
