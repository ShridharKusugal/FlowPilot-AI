import React from 'react';
import { STATUS_LABELS } from '../../types/domain.ts';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

/**
 * Shared design-system tokens — White, Deep Navy & Slate Blue enterprise SaaS system.
 */
export const fpUi = {
  card: 'rounded-lg border border-[#DCE2E9] bg-[#FFFFFF]',
  cardPad: 'p-5 sm:p-6',
  btnPrimary:
    'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-md bg-[#344B68] text-[14px] font-semibold text-[#FFFFFF] hover:bg-[#17263C] disabled:bg-[#9BA8B8] disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap',
  btnSecondary:
    'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] text-[14px] font-medium text-[#202B3A] hover:bg-[#EDF1F5] hover:border-[#C5CED9] disabled:text-[#748194] disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap',
  input:
    'w-full h-10 rounded-md border border-[#DCE2E9] bg-[#FFFFFF] px-3.5 text-[15px] text-[#202B3A] placeholder:text-[#748194] focus:outline-none focus:border-[#344B68] focus:ring-2 focus:ring-[#E5EAF0] transition-colors',
};

/**
 * Restrained semantic status label to distinguish completed, active, pending, and failed states.
 */
export function StatusLabel({ status }: { status: string }) {
  const label = STATUS_LABELS[status] || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const tone =
    ['completed', 'approved', 'pass', 'verified', 'issued'].includes(status)
      ? 'text-[#1E6B45] font-medium'
      : ['active', 'in_progress', 'in_review', 'awaiting_approval', 'clarification_needed', 'clarification_requested'].includes(status)
        ? 'text-[#344B68] font-medium'
        : ['warning', 'on_hold', 'pending', 'draft', 'submitted', 'skipped'].includes(status)
          ? 'text-[#946200] font-medium'
          : ['rejected', 'blocked', 'escalated', 'fail', 'critical', 'cancelled', 'failed'].includes(status)
            ? 'text-[#9B2C2C] font-medium'
            : ['info'].includes(status)
              ? 'text-[#526780] font-medium'
              : 'text-[#596779]';

  return <span className={`text-[14px] whitespace-nowrap ${tone}`}>{label}</span>;
}

export function PriorityText({ priority }: { priority: string }) {
  const tone =
    priority === 'critical'
      ? 'text-[#9B2C2C] font-semibold'
      : priority === 'high'
        ? 'text-[#17263C] font-semibold'
        : priority === 'medium'
          ? 'text-[#526780] font-medium'
          : 'text-[#748194]';
  return <span className={`text-[13px] capitalize ${tone}`}>{priority}</span>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b border-[#DCE2E9] mb-6">
      <div className="min-w-0">
        <h1 className="text-[30px] sm:text-[32px] font-bold tracking-[-0.02em] leading-[1.2] text-[#17263C]">
          {title}
        </h1>
        {description && (
          <p className="text-[15px] sm:text-[16px] text-[#596779] mt-1.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 border border-dashed border-[#DCE2E9] rounded-lg bg-[#FFFFFF]">
      <div className="w-11 h-11 rounded-lg bg-[#E5EAF0] text-[#344B68] flex items-center justify-center mb-3.5">
        {icon}
      </div>
      <h3 className="text-[17px] font-semibold text-[#17263C]">{title}</h3>
      <p className="text-[15px] text-[#596779] mt-1.5 max-w-md leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const maxW =
    size === 'sm'
      ? 'max-w-md'
      : size === 'lg'
        ? 'max-w-2xl'
        : size === 'xl'
          ? 'max-w-4xl'
          : 'max-w-lg';

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#111C2D]/45"
          />
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.14 }}
            className={`relative w-full ${maxW} max-h-[88vh] flex flex-col rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] shadow-lg overflow-hidden`}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#DCE2E9]">
              <div className="min-w-0">
                <h2 className="text-[18px] font-semibold text-[#17263C]">{title}</h2>
                {description && (
                  <p className="text-[14px] text-[#596779] mt-0.5">{description}</p>
                )}
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-md text-[#748194] hover:text-[#17263C] hover:bg-[#EDF1F5] transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-6 py-5 text-[#202B3A]">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="text-[15px] text-[#596779] leading-relaxed mb-6">{message}</p>
      <div className="flex items-center justify-end gap-2.5">
        <button
          onClick={onCancel}
          disabled={busy}
          className={fpUi.btnSecondary}
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          disabled={busy}
          className={`inline-flex items-center justify-center h-10 px-4 text-[14px] font-semibold rounded-md transition-colors cursor-pointer ${
            destructive
              ? 'bg-[#9B2C2C] text-[#FFFFFF] hover:bg-[#7F2020]'
              : 'bg-[#344B68] text-[#FFFFFF] hover:bg-[#17263C]'
          }`}
        >
          {busy ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#DCE2E9]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="py-4 px-5 flex items-center gap-4 animate-pulse">
          <div className="h-3.5 w-24 rounded bg-[#E5EAF0]" />
          <div className="h-3.5 flex-1 rounded bg-[#E5EAF0]" />
          <div className="h-3.5 w-24 rounded bg-[#E5EAF0]" />
          <div className="h-3.5 w-16 rounded bg-[#E5EAF0]" />
        </div>
      ))}
    </div>
  );
}
