import {
  CheckCircle2,
  Clock3,
  HelpCircle,
  ListOrdered,
  Lock,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import type { JobStatus } from '../types/studio';

export type BadgeVariant = JobStatus | 'standby';

interface StatusBadgeProps {
  variant: BadgeVariant;
  label?: string;
}

export const JOB_STATUS_META: Record<
  JobStatus,
  { label: string; shortLabel: string; colorName: string }
> = {
  queued: {
    label: 'Đang xếp hàng',
    shortLabel: 'Đang xếp hàng',
    colorName: 'Xanh dương nhạt',
  },
  running: {
    label: 'Đang chạy',
    shortLabel: 'Đang chạy',
    colorName: 'Xanh lá',
  },
  waiting_qa: {
    label: 'Đang kiểm chứng',
    shortLabel: 'Đang kiểm chứng',
    colorName: 'Tím',
  },
  paused_for_input: {
    label: 'Tạm dừng — chờ chủ trả lời',
    shortLabel: 'Tạm dừng chờ trả lời',
    colorName: 'Hổ phách đậm',
  },
  waiting_user: {
    label: 'Chờ duyệt',
    shortLabel: 'Chờ duyệt',
    colorName: 'Hổ phách',
  },
  done: {
    label: 'Đã xong',
    shortLabel: 'Đã xong',
    colorName: 'Xám',
  },
};

const CONFIG: Record<
  BadgeVariant,
  { defaultLabel: string; classes: string; icon: typeof PlayCircle }
> = {
  queued: {
    defaultLabel: 'Đang xếp hàng',
    classes:
      'bg-sky-50 text-sky-800 border-sky-200/90 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
    icon: ListOrdered,
  },
  running: {
    defaultLabel: 'Đang chạy',
    classes:
      'bg-emerald-50 text-emerald-800 border-emerald-200/90 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    icon: PlayCircle,
  },
  waiting_qa: {
    defaultLabel: 'Đang kiểm chứng',
    classes:
      'bg-purple-50 text-purple-800 border-purple-200/90 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/70',
    icon: ShieldCheck,
  },
  paused_for_input: {
    defaultLabel: 'Tạm dừng — chờ chủ trả lời',
    classes:
      'bg-orange-100/90 text-orange-950 border-orange-300/90 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-700/80',
    icon: HelpCircle,
  },
  waiting_user: {
    defaultLabel: 'Chờ duyệt',
    classes:
      'bg-amber-50 text-amber-800 border-amber-300/90 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700/70',
    icon: Clock3,
  },
  done: {
    defaultLabel: 'Đã xong',
    classes:
      'bg-slate-100 text-slate-700 border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
    icon: CheckCircle2,
  },
  standby: {
    defaultLabel: 'Chờ kích hoạt',
    classes:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700/80',
    icon: Lock,
  },
};

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  const { defaultLabel, classes, icon: Icon } = CONFIG[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? defaultLabel}</span>
    </span>
  );
}
