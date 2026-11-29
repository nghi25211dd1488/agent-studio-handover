import { useState, type FormEvent } from 'react';
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";
import { ArrowRight, ArrowUpRight, Inbox, Send, Trash2 } from 'lucide-react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import type { Dispatch, RoleKey } from '../types/studio';
import {
  formatShortDateVi,
  getDefaultNextRoleKey,
} from '../utils/studioLogic';

const FIELDS = actionFields<typeof Actions>();

interface BriefIntakeDeskProps {
  dispatches: Dispatch[];
  onAddDispatch: (
    brief: string,
    roleKey: RoleKey,
    nextRoleKey?: RoleKey
  ) => Promise<void>;
  onPromoteDispatch: (id: string) => Promise<void>;
  onDeleteDispatch: (id: string) => Promise<void>;
}

const RELAY_PRESET_CHAINS: {
  id: string;
  label: string;
  agentA: RoleKey;
  agentB: RoleKey;
  sampleBrief: string;
}[] = [
  {
    id: 'script-to-review',
    label: 'Biên kịch → Kiểm duyệt',
    agentA: 'bien-kich',
    agentB: 'kiem-duyet',
    sampleBrief:
      'Ep 003 EN — The Venetian Shipwright: Sol viết lời dẫn theo JSON của pack rồi chuyển Kiểm duyệt DeepSeek V4.1 Flash (xhigh) soát nội dung trước khi sang Sản xuất',
  },
  {
    id: 'review-to-prod',
    label: 'Kiểm duyệt → Sản xuất',
    agentA: 'kiem-duyet',
    agentB: 'san-xuat',
    sampleBrief:
      'Ep 003 EN — The Venetian Shipwright: Kiểm duyệt soát bản thảo (cờ → Sol sửa tối đa 1 vòng), đạt thì chuyển Sản xuất đọc giọng George (eleven_v4) + nhạc nền + dựng → Drive',
  },
  {
    id: 'prod-to-qa',
    label: 'Sản xuất → Kiểm chứng',
    agentA: 'san-xuat',
    agentB: 'kiem-chung',
    sampleBrief:
      'Tập 2 VI — Người giặt đồ ở Pompeii: thu giọng Dũng Anda (eleven_v4) + trộn nhạc nền -22 LUFS rồi chuyển Muse QA nghiệm thu',
  },
];

export function BriefIntakeDesk({
  dispatches,
  onAddDispatch,
  onPromoteDispatch,
  onDeleteDispatch,
}: BriefIntakeDeskProps) {
  const [brief, setBrief] = useState('');
  const [roleKey, setRoleKey] = useState<RoleKey>('bien-kich');
  const [nextRoleKey, setNextRoleKey] = useState<RoleKey>('kiem-duyet');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSelectAgentA = (newAgentA: RoleKey) => {
    setRoleKey(newAgentA);
    setNextRoleKey(getDefaultNextRoleKey(newAgentA));
  };

  const handleApplyChainPreset = (
    preset: (typeof RELAY_PRESET_CHAINS)[number]
  ) => {
    setRoleKey(preset.agentA);
    setNextRoleKey(preset.agentB);
    if (!brief.trim()) {
      setBrief(preset.sampleBrief);
    }
    if (error) setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = brief.trim();
    if (!trimmed) {
      setError('Vui lòng nhập nội dung brief trước khi gửi.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onAddDispatch(trimmed, roleKey, nextRoleKey);
      setBrief('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể thêm brief vào hàng chờ.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="khu-d" className="space-y-6">
      {/* Compact Brief Submission Form */}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Quick Relay Presets */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Mẫu luồng nhanh
          </span>
          <div className="flex flex-wrap gap-1.5">
            {RELAY_PRESET_CHAINS.map((preset) => {
              const isActive =
                roleKey === preset.agentA && nextRoleKey === preset.agentB;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyChainPreset(preset)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="brief-content"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Nội dung brief
          </label>
          <textarea
            id="brief-content"
            {...FIELDS.addDispatch.title}
            rows={3}
            value={brief}
            onChange={(e) => {
              setBrief(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Ví dụ: Tập 3 VI — Thợ rèn ở Pompeii: viết kịch bản 15 chương..."
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'brief-error' : undefined}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/15 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {error && (
            <p
              id="brief-error"
              role="alert"
              className="mt-1 text-xs font-medium text-red-600 dark:text-red-400"
            >
              {error}
            </p>
          )}
        </div>

        {/* Agent A -> Agent B */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="brief-seat"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Ghế thực hiện đầu
            </label>
            <select
              id="brief-seat"
              name="roleKey"
              value={roleKey}
              onChange={(e) => handleSelectAgentA(e.target.value as RoleKey)}
              className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {SEATS.map((seat) => (
                <option key={seat.roleKey} value={seat.roleKey}>
                  {seat.name}
                  {seat.standby ? ' (Dự bị)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="brief-next-seat"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Xong chuyển cho
            </label>
            <select
              id="brief-next-seat"
              name="nextRoleKey"
              value={nextRoleKey}
              onChange={(e) => setNextRoleKey(e.target.value as RoleKey)}
              className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-[#1E3A5F] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {SEATS.map((seat) => (
                <option key={seat.roleKey} value={seat.roleKey}>
                  → {seat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          data-action="addDispatch"
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] disabled:opacity-60 sm:text-sm dark:bg-sky-600 dark:hover:bg-sky-500"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Gửi vào hàng chờ</span>
        </button>
      </form>

      {/* Pending Queue */}
      <div className="space-y-2.5 border-t border-slate-200 pt-5 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Hàng chờ tiếp nhận
          </span>
          <span
            data-testid="dispatch-queue-count"
            className="font-mono text-slate-500 tabular-nums dark:text-slate-400"
          >
            {dispatches.length} brief
          </span>
        </div>

        {dispatches.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
            <Inbox
              className="h-5 w-5 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              Chưa có brief nào đang chờ
            </p>
          </div>
        ) : (
          <ul
            data-testid="dispatch-queue-list"
            className="space-y-2.5"
          >
            {dispatches.map((item) => {
              const seatA = SEAT_BY_KEY[item.roleKey];
              const nextKey =
                item.nextRoleKey ?? getDefaultNextRoleKey(item.roleKey);
              const seatB = SEAT_BY_KEY[nextKey];
              return (
                <li
                  key={item.id}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                      <span>{seatA?.shortTitle ?? item.roleKey}</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      <span className="text-[#1E3A5F] dark:text-sky-400">
                        {seatB?.shortTitle ?? nextKey}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {formatShortDateVi(item.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-900 sm:text-sm dark:text-slate-100">
                    {item.brief}
                  </p>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      data-action="promoteDispatch"
                      aria-label={`Nâng brief "${item.brief}" thành việc`}
                      onClick={() => void onPromoteDispatch(item.id)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Nâng thành việc</span>
                    </button>

                    <button
                      type="button"
                      data-action="deleteDispatch"
                      aria-label={`Xóa brief "${item.brief}"`}
                      onClick={() => void onDeleteDispatch(item.id)}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
