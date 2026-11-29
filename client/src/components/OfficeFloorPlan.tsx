import { useState } from 'react';
import {
  Eye,
  Footprints,
  Lock,
  MessageCircle,
  Monitor,
  UserRound,
  Users,
} from 'lucide-react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';
import { OfficeScene3D } from '../scene/OfficeScene3D';
import type { OfficeMovementMode } from '../scene/officeLayout';
import type {
  AgentPresence,
  AgentQuestion,
  Job,
  RoleKey,
  SeatConfig,
  SeatPresenceStatus,
} from '../types/studio';
import {
  getDeskCompletedCount,
  getDeskCurrentJob,
  getDeskWaitingJob,
} from '../utils/studioLogic';
import { StatusBadge } from './StatusBadge';

interface OfficeFloorPlanProps {
  jobs: Job[];
  presences: AgentPresence[];
  questions: AgentQuestion[];
  isDark: boolean;
}

const PRESENCE_BADGE: Record<
  SeatPresenceStatus,
  { label: string; classes: string }
> = {
  working: {
    label: 'Đang làm việc',
    classes:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  waiting: {
    label: 'Chờ chủ duyệt',
    classes:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700/70',
  },
  idle: {
    label: 'Sẵn sàng',
    classes:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  locked: {
    label: 'Đã khóa',
    classes:
      'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800/70 dark:text-slate-400 dark:border-slate-700',
  },
};

function SeatAvatar({
  seat,
  isLocked,
  hasOpenQuestion,
}: {
  seat: SeatConfig;
  isLocked: boolean;
  hasOpenQuestion: boolean;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="relative h-12 w-12 shrink-0">
      <div className="h-full w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
        {imgError ? (
          <div className="flex h-full w-full items-center justify-center text-slate-500 dark:text-slate-400">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </div>
        ) : (
          <img
            src={seat.portraitUrl}
            alt={`Chân dung ${seat.name}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover object-top ${
              isLocked ? 'grayscale-[60%] opacity-75' : ''
            }`}
          />
        )}
      </div>

      {/* Amber ? indicator when seat has an open AgentQuestion (Section 5 & 9) */}
      {hasOpenQuestion && (
        <span
          data-testid={`seat-question-mark-${seat.roleKey}`}
          title="Ghế đang có câu hỏi mở chờ được chốt"
          className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-amber-500 font-mono text-xs font-bold text-white shadow-xs dark:border-slate-900"
        >
          ?
        </span>
      )}

      {/* Lock indicator for a locked seat (Section 5 & 9) */}
      {isLocked && (
        <span
          data-testid={`seat-lock-icon-${seat.roleKey}`}
          aria-hidden="true"
          className="absolute right-0.5 bottom-0.5 inline-flex h-4 w-4 items-center justify-center rounded bg-white/95 text-slate-700 shadow-2xs dark:bg-slate-900/95 dark:text-slate-300"
        >
          <Lock className="h-2.5 w-2.5" />
        </span>
      )}
    </div>
  );
}

export function OfficeFloorPlan({
  jobs,
  presences,
  questions,
  isDark,
}: OfficeFloorPlanProps) {
  const [selectedRole, setSelectedRole] = useState<RoleKey | null>(null);
  const [movementMode, setMovementMode] = useState<OfficeMovementMode>('auto');
  const [moveHint, setMoveHint] = useState<string>(
    'Kéo để xoay góc nhìn · Nhấp bàn/nhân vật hoặc chọn ghế bên phải để soi · Nhấp nền sàn để di chuyển'
  );

  const inspectedSeat = selectedRole ? SEAT_BY_KEY[selectedRole] : null;

  return (
    <section
      id="khu-b"
      aria-labelledby="heading-khu-b"
      className="scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Standardized Module Header Bar + Integrated 3D Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1
            id="heading-khu-b"
            className="text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-slate-50"
          >
            Văn phòng 3D · 9 Ghế chuyên trách
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chế độ di chuyển nhân vật trong văn phòng"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
          >
            <button
              type="button"
              onClick={() => {
                setMovementMode('auto');
                setMoveHint(
                  'Chế độ tự do: ghế có việc ngồi tại bàn, ghế rảnh đi lại trao đổi quanh văn phòng.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'auto'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tự do di chuyển</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMovementMode('meeting');
                setMoveHint(
                  'Họp bàn trung tâm: các ghế có bàn tập trung tại bàn họp.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'meeting'
                  ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Họp bàn trung tâm</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMovementMode('desks');
                setMoveHint(
                  'Về bàn làm việc: tất cả ghế quay về vị trí bàn chuyên trách của mình.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'desks'
                  ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Về bàn làm việc</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSelectedRole(null)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedRole === null
                ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Toàn cảnh</span>
          </button>
        </div>
      </div>

      {/* Unified 2-Pane Split: Left 3D Stage (7 cols) + Right 6-Seat Presence Directory (5 cols) */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800">
        {/* Left Pane: Unobstructed 3D Virtual Office */}
        <div className="flex min-w-0 flex-col lg:col-span-7">
          <OfficeScene3D
            jobs={jobs}
            presences={presences}
            questions={questions}
            isDark={isDark}
            selectedRole={selectedRole}
            movementMode={movementMode}
            onSelectRole={setSelectedRole}
            onHintChange={setMoveHint}
          />

          {/* Quick 9-Seat Switcher Bar (especially ergonomic on mobile viewports) */}
          <div
            data-testid="office-seat-quick-strip"
            className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70"
          >
            <button
              type="button"
              onClick={() => setSelectedRole(null)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                selectedRole === null
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <span>Toàn cảnh (9)</span>
            </button>
            {SEATS.map((seat) => {
              const isSelected = selectedRole === seat.roleKey;
              const runningJob = getDeskCurrentJob(jobs, seat.roleKey);
              const waitingJob = getDeskWaitingJob(jobs, seat.roleKey);
              const dotClass = runningJob
                ? 'bg-emerald-500'
                : waitingJob
                  ? 'bg-amber-500'
                  : 'bg-slate-400';
              return (
                <button
                  key={seat.roleKey}
                  type="button"
                  data-testid={`quick-strip-seat-${seat.roleKey}`}
                  onClick={() =>
                    setSelectedRole((prev) =>
                      prev === seat.roleKey ? null : seat.roleKey
                    )
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSelected ? 'bg-white' : dotClass
                    }`}
                  />
                  <span>{seat.shortTitle}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/60 px-4 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <span className="min-w-0 truncate">{moveHint}</span>
            {inspectedSeat && (
              <div
                data-testid="selected-desk-inspector"
                className="flex items-center gap-2 shrink-0"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Đang soi: {inspectedSeat.name}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedRole(null)}
                  className="font-medium text-[#1E3A5F] underline hover:no-underline dark:text-sky-400"
                >
                  Về góc toàn cảnh 3D
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Standardized 6-Seat Presence Roster (bubbleText, ?, lockReason, activeJobId) */}
        <div className="min-w-0 divide-y divide-slate-200 lg:col-span-5 dark:divide-slate-800">
          {SEATS.map((seat) => {
            const presence = presences.find((p) => p.roleKey === seat.roleKey);
            const openQuestion = questions.find(
              (q) => q.fromRoleKey === seat.roleKey && q.status === 'open'
            );
            const activeJobFromPresence = presence?.activeJobId
              ? jobs.find((j) => j.id === presence.activeJobId) ?? null
              : null;
            const activeJob =
              activeJobFromPresence ??
              getDeskCurrentJob(jobs, seat.roleKey) ??
              getDeskWaitingJob(jobs, seat.roleKey);
            const completedCount = getDeskCompletedCount(jobs, seat.roleKey);

            const isLocked = Boolean(presence?.locked ?? seat.standby);
            const lockReason =
              presence?.lockReason ?? seat.standbyReason ?? 'Ghế đang tạm dừng';
            const seatStatus: SeatPresenceStatus =
              presence?.seatStatus ??
              (isLocked ? 'locked' : activeJob ? 'working' : 'idle');
            const badgeMeta = PRESENCE_BADGE[seatStatus];
            const isSelected = selectedRole === seat.roleKey;

            return (
              <article
                key={seat.roleKey}
                data-testid={`desk-${seat.roleKey}`}
                onClick={() =>
                  setSelectedRole(isSelected ? null : seat.roleKey)
                }
                className={`cursor-pointer px-4 py-3 transition-colors ${
                  isSelected
                    ? 'bg-sky-50/70 dark:bg-sky-950/30'
                    : isLocked
                      ? 'bg-slate-50/70 hover:bg-slate-100/70 dark:bg-slate-900/40 dark:hover:bg-slate-800/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  <SeatAvatar
                    seat={seat}
                    isLocked={isLocked}
                    hasOpenQuestion={Boolean(openQuestion)}
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {seat.name}
                        </h3>
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                          ({seat.roleKey})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {openQuestion && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900 dark:border-amber-700 dark:bg-amber-900/60 dark:text-amber-200">
                            ? Câu hỏi mở
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${badgeMeta.classes}`}
                        >
                          {isLocked && (
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          )}
                          <span>{badgeMeta.label}</span>
                        </span>
                      </div>
                    </div>

                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Model: {seat.model}
                    </p>

                    {/* Speech Bubble (bubbleText from AgentPresence) */}
                    {presence?.bubbleText && (
                      <div
                        data-testid={`seat-bubble-${seat.roleKey}`}
                        className="flex items-start gap-1.5 rounded-lg border border-slate-200/90 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
                      >
                        <MessageCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                          aria-hidden="true"
                        />
                        <span className="italic">“{presence.bubbleText}”</span>
                      </div>
                    )}

                    {/* Lock Reason (khi ghế bị khóa) + Việc trên bàn (activeJobId) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        {isLocked && (
                          <p
                            data-testid={`seat-lock-reason-${seat.roleKey}`}
                            className="font-medium text-amber-800 dark:text-amber-300"
                          >
                            Khóa: {lockReason}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-500 dark:text-slate-400">
                            Việc trên bàn:
                          </span>
                          {activeJob ? (
                            <>
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                {activeJob.title}
                              </span>
                              <StatusBadge variant={activeJob.status} />
                            </>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              Bàn trống · đã xong{' '}
                              <strong className="font-mono text-slate-700 dark:text-slate-300">
                                {completedCount}
                              </strong>{' '}
                              việc
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label={seat.agentName}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRole(seat.roleKey);
                        }}
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          isSelected
                            ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {seat.agentName}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
