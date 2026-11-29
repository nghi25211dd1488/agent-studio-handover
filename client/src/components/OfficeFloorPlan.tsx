import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Box,
  Building2,
  Eye,
  Footprints,
  Lock,
  MessageCircle,
  Monitor,
  UserRound,
  Users,
} from 'lucide-react';
import { SEAT_BY_KEY, SEATS } from '../data/studioData';

const OfficeScene3D = lazy(() =>
  import('../scene/OfficeScene3D').then((m) => ({ default: m.OfficeScene3D }))
);
import {
  DEPARTMENT_ORDER,
  DEPARTMENTS,
  getDepartmentForRole,
  type DepartmentKey,
  type OfficeMovementMode,
} from '../scene/officeLayout';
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
  /** True when user explicitly opens the dedicated 3D Office tab */
  eager3D?: boolean;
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

const DEPT_ACCENT_BAR: Record<DepartmentKey, string> = {
  writing: 'bg-sky-600 dark:bg-sky-400',
  qa: 'bg-indigo-600 dark:bg-indigo-400',
  production: 'bg-emerald-600 dark:bg-emerald-400',
  executive: 'bg-amber-600 dark:bg-amber-400',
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
    <div className="relative h-11 w-11 shrink-0">
      <div className="h-full w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
        {imgError ? (
          <div className="flex h-full w-full items-center justify-center text-slate-500 dark:text-slate-400">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </div>
        ) : (
          <img
            src={seat.portraitUrl}
            alt={`Chân dung ${seat.name}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover object-top ${
              isLocked ? 'grayscale-[60%] opacity-75' : ''
            }`}
          />
        )}
      </div>

      {hasOpenQuestion && (
        <span
          data-testid={`seat-question-mark-${seat.roleKey}`}
          title="Ghế đang có câu hỏi mở chờ được chốt"
          className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-amber-500 font-mono text-xs font-bold text-white shadow-xs dark:border-slate-900"
        >
          ?
        </span>
      )}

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
  eager3D = false,
}: OfficeFloorPlanProps) {
  const [selectedRole, setSelectedRole] = useState<RoleKey | null>(null);
  const [selectedDepartment, setSelectedDepartment] =
    useState<DepartmentKey | null>(null);
  const [movementMode, setMovementMode] = useState<OfficeMovementMode>('auto');
  const [moveHint, setMoveHint] = useState<string>(
    '4 phòng ban tách biệt vách kính · Chọn phòng hoặc bàn để soi 3D · Kéo để xoay góc nhìn'
  );
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [shouldMount3D, setShouldMount3D] = useState<boolean>(() => eager3D);

  // Sync if user navigates directly into the dedicated 3D Office tab (eager3D=true)
  useEffect(() => {
    if (eager3D && !shouldMount3D) {
      setShouldMount3D(true);
    }
  }, [eager3D, shouldMount3D]);

  const inspectedSeat = selectedRole ? SEAT_BY_KEY[selectedRole] : null;
  const inspectedDept = selectedDepartment
    ? DEPARTMENTS[selectedDepartment]
    : null;

  const handleSelectRole = (roleKey: RoleKey | null) => {
    setSelectedRole(roleKey);
    if (roleKey) {
      setSelectedDepartment(getDepartmentForRole(roleKey));
    }
  };

  const handleSelectDepartment = (deptKey: DepartmentKey | null) => {
    setSelectedRole(null);
    setSelectedDepartment(deptKey);
    if (deptKey) {
      setMoveHint(
        `Đang quan sát ${DEPARTMENTS[deptKey].name} — ${DEPARTMENTS[deptKey].subtitle}.`
      );
    } else {
      setMoveHint(
        'Góc toàn cảnh 4 phòng ban: Kịch bản & Biên tập · Kiểm duyệt & QA · Xưởng Sản xuất · Phòng Phán Xử.'
      );
    }
  };

  return (
    <section
      id="khu-b"
      aria-labelledby="heading-khu-b"
      className="scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Bar + Movement Controls */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-2.5">
          <Building2
            className="h-4 w-4 text-[#1E3A5F] dark:text-sky-400"
            aria-hidden="true"
          />
          <h1
            id="heading-khu-b"
            className="text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-slate-50"
          >
            Văn phòng 3D · 4 Phòng ban · 9 Ghế chuyên trách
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
                  'Chế độ tự do: ghế có việc ngồi tại phòng, ghế rảnh đi lại qua hành lang trung tâm.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'auto'
                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tự do</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMovementMode('meeting');
                setMoveHint(
                  'Họp bàn trung tâm: 9 ghế tập trung tại sảnh điều phối.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'meeting'
                  ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Họp sảnh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMovementMode('desks');
                setMoveHint(
                  'Về bàn làm việc: toàn bộ 9 ghế quay về đúng phòng ban chuyên trách.'
                );
              }}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                movementMode === 'desks'
                  ? 'bg-[#1E3A5F] text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Về phòng</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSelectDepartment(null)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              selectedRole === null && selectedDepartment === null
                ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Toàn cảnh</span>
          </button>
        </div>
      </div>

      {/* Department Camera Switcher Bar */}
      <div
        data-testid="office-department-bar"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60"
      >
        <button
          type="button"
          data-testid="dept-camera-all"
          onClick={() => handleSelectDepartment(null)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
            selectedDepartment === null && selectedRole === null
              ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <span>Toàn cảnh · 4 phòng</span>
        </button>

        {DEPARTMENT_ORDER.map((deptKey) => {
          const dept = DEPARTMENTS[deptKey];
          const busyCount = dept.members.filter((m) =>
            Boolean(getDeskCurrentJob(jobs, m))
          ).length;
          const isActive = selectedDepartment === deptKey && selectedRole === null;

          return (
            <button
              key={deptKey}
              type="button"
              data-testid={`dept-camera-${deptKey}`}
              onClick={() =>
                handleSelectDepartment(isActive ? null : deptKey)
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isActive ? 'bg-white' : DEPT_ACCENT_BAR[deptKey]
                }`}
              />
              <span
                className={`font-mono text-[10px] font-bold ${
                  isActive
                    ? 'text-white/90'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {dept.roomCode}
              </span>
              <span>{dept.shortName}</span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  isActive
                    ? 'text-white/85'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {busyCount}/{dept.members.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* 2-Pane Split: Left 3D Stage (7 cols) + Right Department-Grouped 9-Seat Roster (5 cols) */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800">
        {/* Left Pane: 3D Virtual Office (Lazy-Hydrated WebGL + Instant 2D Mobile Map) */}
        <div
          ref={stageContainerRef}
          className="flex min-w-0 flex-col lg:col-span-7"
        >
          {shouldMount3D ? (
            <Suspense
              fallback={
                <div className="flex h-[340px] w-full flex-col items-center justify-center gap-2 bg-slate-100/80 text-xs text-slate-500 sm:h-[420px] lg:h-[520px] dark:bg-slate-950/70 dark:text-slate-400">
                  <Box className="h-6 w-6 animate-pulse text-[#1E3A5F] dark:text-sky-400" />
                  <span>Đang khởi tạo mô hình văn phòng 3D...</span>
                </div>
              }
            >
              <OfficeScene3D
                jobs={jobs}
                presences={presences}
                questions={questions}
                isDark={isDark}
                selectedRole={selectedRole}
                selectedDepartment={selectedDepartment}
                movementMode={movementMode}
                onSelectRole={handleSelectRole}
                onSelectDepartment={handleSelectDepartment}
                onHintChange={setMoveHint}
              />
            </Suspense>
          ) : (
            <div
              data-testid="office-fast-2d-map"
              className="flex min-h-[300px] flex-col justify-between gap-4 bg-slate-50/70 p-4 sm:min-h-[380px] lg:min-h-[520px] dark:bg-slate-950/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Sơ đồ 4 Phòng ban · Chế độ tải tức thì
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tối ưu tải trang tức thì (&lt; 0.5s) — chọn ghế để kiểm tra hoặc bật mô hình 3D WebGL khi cần
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="btn-activate-3d-scene"
                  onClick={() => setShouldMount3D(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bật không gian 3D</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DEPARTMENT_ORDER.map((deptKey) => {
                  const dept = DEPARTMENTS[deptKey];
                  const busyCount = dept.members.filter((m) =>
                    Boolean(getDeskCurrentJob(jobs, m))
                  ).length;
                  return (
                    <div
                      key={deptKey}
                      className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${DEPT_ACCENT_BAR[deptKey]}`}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                            {dept.roomCode}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {dept.shortName}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                          {busyCount}/{dept.members.length}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {dept.members.map((roleKey) => {
                          const seat = SEAT_BY_KEY[roleKey];
                          const running = Boolean(getDeskCurrentJob(jobs, roleKey));
                          return (
                            <button
                              key={roleKey}
                              type="button"
                              onClick={() => handleSelectRole(roleKey)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                                selectedRole === roleKey
                                  ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-sky-500 dark:bg-sky-600'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  running ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span>{seat.shortTitle}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick 9-Seat Switcher Bar */}
          <div
            data-testid="office-seat-quick-strip"
            className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70"
          >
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
                    handleSelectRole(isSelected ? null : seat.roleKey)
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
            {(inspectedSeat || inspectedDept) && (
              <div
                data-testid="selected-desk-inspector"
                className="flex shrink-0 items-center gap-2"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Đang soi:{' '}
                  {inspectedSeat ? inspectedSeat.name : inspectedDept?.name}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectDepartment(null)}
                  className="font-medium text-[#1E3A5F] underline hover:no-underline dark:text-sky-400"
                >
                  Về toàn cảnh
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Pane: Department-Grouped 9-Seat Roster (synced with selected department) */}
        <div className="min-w-0 max-h-[640px] overflow-y-auto divide-y divide-slate-200 lg:col-span-5 dark:divide-slate-800">
          {selectedDepartment && (
            <div className="flex items-center justify-between gap-2 bg-sky-50/70 px-4 py-2 text-xs dark:bg-sky-950/40">
              <span className="font-semibold text-[#1E3A5F] dark:text-sky-300">
                Đang xem: {DEPARTMENTS[selectedDepartment].name}
              </span>
              <button
                type="button"
                onClick={() => handleSelectDepartment(null)}
                className="font-medium text-slate-600 underline hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                Xem cả 4 phòng
              </button>
            </div>
          )}
          {(selectedDepartment ? [selectedDepartment] : DEPARTMENT_ORDER).map(
            (deptKey) => {
            const dept = DEPARTMENTS[deptKey];
            const deptSeats = dept.members
              .map((rk) => SEAT_BY_KEY[rk])
              .filter((s): s is SeatConfig => Boolean(s));
            const activeInDept = deptSeats.filter((s) =>
              Boolean(getDeskCurrentJob(jobs, s.roleKey))
            ).length;
            const isDeptFocused =
              selectedDepartment === deptKey && selectedRole === null;

            return (
              <div
                key={deptKey}
                data-testid={`department-roster-${deptKey}`}
                className="divide-y divide-slate-100 dark:divide-slate-800/80"
              >
                {/* Department Group Header */}
                <div
                  className={`flex items-center justify-between gap-2 px-4 py-2 transition-colors ${
                    isDeptFocused
                      ? 'bg-sky-50/80 dark:bg-sky-950/40'
                      : 'bg-slate-50/90 dark:bg-slate-900/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectDepartment(deptKey)}
                    className="flex min-w-0 items-center gap-2 text-left"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-3.5 w-1 shrink-0 rounded-full ${DEPT_ACCENT_BAR[deptKey]}`}
                    />
                    <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {dept.roomCode}
                    </span>
                    <span className="truncate text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      {dept.name}
                    </span>
                  </button>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:text-slate-400">
                    {activeInDept}/{deptSeats.length} đang chạy
                  </span>
                </div>

                {/* Member Seats inside this Department */}
                {deptSeats.map((seat) => {
                  const presence = presences.find(
                    (p) => p.roleKey === seat.roleKey
                  );
                  const openQuestion = questions.find(
                    (q) => q.fromRoleKey === seat.roleKey && q.status === 'open'
                  );
                  const activeJobFromPresence = presence?.activeJobId
                    ? (jobs.find((j) => j.id === presence.activeJobId) ?? null)
                    : null;
                  const activeJob =
                    activeJobFromPresence ??
                    getDeskCurrentJob(jobs, seat.roleKey) ??
                    getDeskWaitingJob(jobs, seat.roleKey);
                  const completedCount = getDeskCompletedCount(
                    jobs,
                    seat.roleKey
                  );

                  const isLocked = Boolean(presence?.locked ?? seat.standby);
                  const lockReason =
                    presence?.lockReason ??
                    seat.standbyReason ??
                    'Ghế đang tạm dừng';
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
                        handleSelectRole(isSelected ? null : seat.roleKey)
                      }
                      className={`cursor-pointer px-4 py-2.5 transition-colors ${
                        isSelected
                          ? 'bg-sky-50/70 dark:bg-sky-950/30'
                          : isLocked
                            ? 'bg-slate-50/70 hover:bg-slate-100/70 dark:bg-slate-900/40 dark:hover:bg-slate-800/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <SeatAvatar
                          seat={seat}
                          isLocked={isLocked}
                          hasOpenQuestion={Boolean(openQuestion)}
                        />

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                                {seat.name}
                              </h3>
                              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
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
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${badgeMeta.classes}`}
                              >
                                {isLocked && (
                                  <Lock
                                    className="h-2.5 w-2.5"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>{badgeMeta.label}</span>
                              </span>
                            </div>
                          </div>

                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            Model: {seat.model}
                          </p>

                          {presence?.bubbleText && (
                            <div
                              data-testid={`seat-bubble-${seat.roleKey}`}
                              className="flex items-start gap-1.5 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
                            >
                              <MessageCircle
                                className="mt-0.5 h-3 w-3 shrink-0 text-[#1E3A5F] dark:text-sky-400"
                                aria-hidden="true"
                              />
                              <span className="line-clamp-2 italic">
                                “{presence.bubbleText}”
                              </span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
                                  Trên bàn:
                                </span>
                                {activeJob ? (
                                  <>
                                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                                      {activeJob.title}
                                    </span>
                                    <StatusBadge variant={activeJob.status} />
                                  </>
                                ) : (
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Trống · xong{' '}
                                    <strong className="font-mono text-slate-700 dark:text-slate-300">
                                      {completedCount}
                                    </strong>
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              aria-label={seat.agentName}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectRole(seat.roleKey);
                              }}
                              className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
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
            );
          })}
        </div>
      </div>
    </section>
  );
}
