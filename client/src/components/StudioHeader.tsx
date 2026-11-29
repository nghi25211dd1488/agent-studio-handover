import {
  Activity,
  Command,
  Film,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Users,
} from 'lucide-react';

export type StudioViewTab = 'boss' | 'videos' | 'dispatch' | 'office';

interface StudioHeaderProps {
  activeTab: StudioViewTab;
  onChangeTab: (tab: StudioViewTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  pendingApprovalCount: number;
  openQuestionCount: number;
  completedVideoCount: number;
  pendingDispatchCount: number;
  expiringResourceCount: number;
  /** Space v4: boss messages still waiting for a reply (job_messages). */
  openMessageCount: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenBriefDrawer: () => void;
  onOpenResourceDrawer: () => void;
  onOpenCommandPalette: () => void;
  /** Space v4: jump to the dispatch board where the message threads live. */
  onJumpToMessages: () => void;
}

export function StudioHeader({
  activeTab,
  onChangeTab,
  isDark,
  onToggleTheme,
  pendingApprovalCount,
  openQuestionCount,
  completedVideoCount,
  pendingDispatchCount,
  expiringResourceCount,
  openMessageCount,
  isRefreshing,
  onRefresh,
  onOpenBriefDrawer,
  onOpenResourceDrawer,
  onOpenCommandPalette,
  onJumpToMessages,
}: StudioHeaderProps) {
  const totalBossItems = pendingApprovalCount + openQuestionCount;

  const navTabs: {
    id: StudioViewTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
    urgent?: boolean;
  }[] = [
    {
      id: 'boss',
      label: 'Bàn Chủ',
      icon: LayoutDashboard,
      count: totalBossItems > 0 ? totalBossItems : undefined,
      urgent: totalBossItems > 0,
    },
    {
      id: 'videos',
      label: 'Kho Video',
      icon: Film,
      count: completedVideoCount > 0 ? completedVideoCount : undefined,
    },
    {
      id: 'dispatch',
      label: 'Điều phối',
      icon: Layers,
    },
    {
      id: 'office',
      label: 'Văn phòng 3D',
      icon: Users,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-950/95">
      {/* Phone anti-drift: the bar wraps instead of forcing the page wider
          than the viewport; the tab strip scrolls inside its own box. */}
      <div className="mx-auto flex min-h-14 w-full max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-1.5 sm:px-6 lg:flex-nowrap lg:px-8 lg:py-0">
        {/* Left: Wordmark + 4 Clean Primary Workspace Tabs */}
        <div className="flex min-w-0 max-w-full items-center gap-4 lg:gap-6">
          <button
            type="button"
            onClick={() => onChangeTab('boss')}
            className="flex items-center gap-2 font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-50"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E3A5F] font-mono text-xs font-bold text-white dark:bg-sky-600">
              AS
            </span>
            <span className="hidden sm:inline">Agent Studio</span>
          </button>

          <nav
            role="tablist"
            aria-label="Phân vùng chính Agent Studio"
            className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto"
          >
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => onChangeTab(tab.id)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors sm:px-3 ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                        isActive
                          ? tab.urgent
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                          : tab.urgent
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Primary Drawer Actions (+ Giao việc, Nguồn AI) + Quiet Utility Icons.
            Space anti-drift: this cluster wraps (min-w-0 max-w-full flex-wrap)
            instead of shrink-0 pushing the whole page sideways on phones. */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenBriefDrawer}
            data-testid="btn-open-brief-drawer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Giao việc</span>
            {pendingDispatchCount > 0 && (
              <span className="rounded-full bg-white/20 px-1.5 font-mono text-[10px] tabular-nums">
                {pendingDispatchCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenResourceDrawer}
            data-testid="btn-open-resource-drawer"
            title="Mở ngăn quản lý nguồn AI & sức khỏe hệ thống"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Activity className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span className="hidden md:inline">Nguồn AI</span>
            {expiringResourceCount > 0 && (
              <span
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-100 px-1 font-mono text-[10px] font-bold text-amber-900 tabular-nums dark:bg-amber-900/60 dark:text-amber-200"
                title={`${expiringResourceCount} nguồn sắp hết hạn (< 14 ngày)`}
              >
                {expiringResourceCount}
              </span>
            )}
          </button>

          {/* Space v4: per-job message threads waiting on a reply */}
          <button
            type="button"
            onClick={onJumpToMessages}
            data-testid="btn-header-messages"
            title="Tin nhắn theo việc đang chờ trả lời — mở Bảng điều phối"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              openMessageCount > 0
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Tin chờ trả lời:</span>
            <span className="font-mono tabular-nums">{openMessageCount}</span>
          </button>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            data-testid="btn-open-command-palette"
            aria-label="Mở bảng lệnh nhanh (Ctrl+K)"
            title="Lệnh nhanh (⌘K / Ctrl+K)"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Command className="h-3.5 w-3.5" aria-hidden="true" />
            <kbd className="hidden font-mono text-[10px] font-semibold sm:inline">
              K
            </kbd>
          </button>

          {/* Live board: App polls getStudio silently every 5 seconds */}
          <span
            data-testid="live-sync-chip"
            title="Bảng tự làm mới mỗi 5 giây"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-500"
            />
            <span className="hidden md:inline">Trực tiếp · 5s</span>
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            data-action="getStudio"
            aria-label="Làm mới dữ liệu"
            title="Làm mới dữ liệu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
            }
            title={isDark ? 'Chế độ sáng' : 'Chế độ tối'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shrink-0 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
