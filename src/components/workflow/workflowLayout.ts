import React from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type { ApiWorkflowTask } from '../../lib/apiClient.ts';

export type StageStatusKey = ApiWorkflowTask['status'] | 'skipped' | 'cancelled';

export interface StageStatusStyle {
  key: StageStatusKey;
  label: string;
  text: string;
  badgeBg: string;
  border: string;
  iconColor: string;
  dotColor: string;
}

export const DIRECTORY_ASSIGNEES = [
  { uid: 'demo-emp-01', name: 'Arjun Sharma (DEV)' },
  { uid: 'demo-mgr-dev', name: 'Rohan Kulkarni (DEV)' },
  { uid: 'demo-fin-01', name: 'Meera Nair (FIN)' },
  { uid: 'demo-proc-01', name: 'Vikram Deshmukh (PROC)' },
  { uid: 'demo-dir-01', name: 'Priya Menon (ADM)' },
  { uid: 'demo-it-01', name: 'Karthik Iyer (IT)' },
];

export function getStageStatusStyle(status: StageStatusKey | string): StageStatusStyle {
  switch (status) {
    case 'completed':
      return {
        key: 'completed',
        label: 'Completed',
        text: 'text-[#1E6B45]',
        badgeBg: 'bg-[#EEF6F1]',
        border: 'border-[#C8E0D3]',
        iconColor: 'text-[#1E6B45]',
        dotColor: 'bg-[#1E6B45]',
      };
    case 'active':
      return {
        key: 'active',
        label: 'In Progress',
        text: 'text-[#344B68]',
        badgeBg: 'bg-[#EDF1F5]',
        border: 'border-[#DCE2E9]',
        iconColor: 'text-[#344B68]',
        dotColor: 'bg-[#344B68]',
      };
    case 'awaiting_approval':
      return {
        key: 'awaiting_approval',
        label: 'Awaiting Approval',
        text: 'text-[#946200]',
        badgeBg: 'bg-[#FBF6EC]',
        border: 'border-[#E8D8B5]',
        iconColor: 'text-[#946200]',
        dotColor: 'bg-[#946200]',
      };
    case 'rejected':
    case 'failed':
    case 'cancelled':
      return {
        key: status as StageStatusKey,
        label: status === 'rejected' ? 'Rejected' : status === 'cancelled' ? 'Cancelled' : 'Failed',
        text: 'text-[#9B2C2C]',
        badgeBg: 'bg-[#FDF2F2]',
        border: 'border-[#EBCACA]',
        iconColor: 'text-[#9B2C2C]',
        dotColor: 'bg-[#9B2C2C]',
      };
    case 'skipped':
      return {
        key: 'skipped',
        label: 'Skipped',
        text: 'text-[#596779]',
        badgeBg: 'bg-[#F3F5F8]',
        border: 'border-[#DCE2E9]',
        iconColor: 'text-[#748194]',
        dotColor: 'bg-[#9BA8B8]',
      };
    default:
      return {
        key: 'pending',
        label: 'Upcoming',
        text: 'text-[#596779]',
        badgeBg: 'bg-[#F3F5F8]',
        border: 'border-[#DCE2E9]',
        iconColor: 'text-[#748194]',
        dotColor: 'bg-[#C5CED9]',
      };
  }
}

export function StageStatusIcon({
  status,
  className = 'w-4 h-4',
}: {
  status: string;
  className?: string;
}) {
  switch (status) {
    case 'completed':
      return React.createElement(CheckCircle2, { className });
    case 'active':
      return React.createElement(Loader2, { className });
    case 'awaiting_approval':
      return React.createElement(Clock, { className });
    case 'rejected':
    case 'failed':
    case 'cancelled':
      return React.createElement(XCircle, { className });
    case 'skipped':
      return React.createElement(SkipForward, { className });
    default:
      return React.createElement(Circle, { className });
  }
}

export function getWorkflowStatusLabel(status: string): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Submitted';
    case 'under_ai_analysis':
      return 'Under AI Analysis';
    case 'awaiting_approval':
      return 'Awaiting Approval';
    case 'active':
    case 'in_progress':
      return 'In Progress';
    case 'on_hold':
      return 'On Hold';
    case 'completed':
      return 'Completed';
    case 'rejected':
      return 'Rejected';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
      return 'Pending';
    default:
      return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function getWorkflowStatusTone(status: string): {
  text: string;
  bg: string;
  border: string;
  bar: string;
  dot: string;
} {
  switch (status) {
    case 'completed':
      return {
        text: 'text-[#1E6B45] font-semibold',
        bg: 'bg-[#EEF6F1]',
        border: 'border-[#C8E0D3]',
        bar: 'bg-[#1E6B45]',
        dot: 'bg-[#1E6B45]',
      };
    case 'awaiting_approval':
    case 'on_hold':
      return {
        text: 'text-[#946200] font-semibold',
        bg: 'bg-[#FBF6EC]',
        border: 'border-[#E8D8B5]',
        bar: 'bg-[#344B68]',
        dot: 'bg-[#946200]',
      };
    case 'rejected':
    case 'failed':
    case 'cancelled':
      return {
        text: 'text-[#9B2C2C] font-semibold',
        bg: 'bg-[#FDF2F2]',
        border: 'border-[#EBCACA]',
        bar: 'bg-[#9B2C2C]',
        dot: 'bg-[#9B2C2C]',
      };
    case 'draft':
    case 'pending':
    case 'submitted':
      return {
        text: 'text-[#596779] font-medium',
        bg: 'bg-[#F3F5F8]',
        border: 'border-[#DCE2E9]',
        bar: 'bg-[#526780]',
        dot: 'bg-[#748194]',
      };
    default:
      return {
        text: 'text-[#344B68] font-semibold',
        bg: 'bg-[#EDF1F5]',
        border: 'border-[#DCE2E9]',
        bar: 'bg-[#344B68]',
        dot: 'bg-[#344B68]',
      };
  }
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDuration(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return '—';
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins} min`;
  }
  if (hours >= 48) {
    return `${(hours / 24).toFixed(1)} days`;
  }
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
}

export function computeOverdueInfo(
  status: string,
  expectedOrDeadlineIso: string | null | undefined
): { isOverdue: boolean; overdueHours: number } {
  if (!expectedOrDeadlineIso) {
    return { isOverdue: false, overdueHours: 0 };
  }
  if (
    status === 'completed' ||
    status === 'rejected' ||
    status === 'failed' ||
    status === 'cancelled' ||
    status === 'skipped' ||
    status === 'pending'
  ) {
    return { isOverdue: false, overdueHours: 0 };
  }
  const deadlineMs = new Date(expectedOrDeadlineIso).getTime();
  if (Number.isNaN(deadlineMs)) {
    return { isOverdue: false, overdueHours: 0 };
  }
  const diffHours = (deadlineMs - Date.now()) / 3600000;
  if (diffHours < 0) {
    return {
      isOverdue: true,
      overdueHours: Number(Math.abs(diffHours).toFixed(1)),
    };
  }
  return { isOverdue: false, overdueHours: 0 };
}
