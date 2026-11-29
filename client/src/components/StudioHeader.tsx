import {
  Activity,
  Box,
  Building2,
  Film,
  Gavel,
  GitBranch,
  Layers,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';

export type StudioViewTab = 'boss' | 'router' | 'videos' | 'dispatch' | 'office';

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
  openMessageCount?: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenBriefDrawer: () => void;
  onOpenResourceDrawer: () => void;
  onOpenCommandPalette: () => void;
  onJumpToMessages?: () => void;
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
  openMessageCount = 0,
  isRefreshing,
  onRefresh,
  onOpenBriefDrawer,
  onOpenResourceDrawer,
  onOpenCommandPalette,
  onJumpToMessages,
}: StudioHeaderProps) {
  const bossAttentionCount = pendingApprovalCount + openQuestionCount;

  const tabs: {
    id: StudioViewTab;
    label: string;
    mobileLabel: string;
    icon: typeof Gavel;
    badge?: number;
    badgeTone?: 'amber' | 'emerald' | 'slate';
  }[] = [
    {
      id: 'boss',
      label: 'Bàn Chủ',
      mobileLabel: 'Bàn Chủ',
      icon: Gavel,
      badge: bossAttentionCount > 0 ? bossAttentionCount : undefined,
      badgeTone: 'amber',
    },
    {
      id: 'router',
      label: 'Prompt Router',
      mobileLabel: 'Router',
      icon: GitBranch,
    },
    {
      id: 'videos',
      label: 'Kho Video',
      mobileLabel: 'Video',
      icon: Film,
      badge: completedVideoCount > 0 ? completedVideoCount : undefined,
      badgeTone: 'emerald',
    },
    {
      id: 'dispatch',
      label: 'Bảng điều phối',
      mobileLabel: 'Điều phối',
      icon: Layers,
      badge: openMessageCount > 0 ? openMessageCount : undefined,
      badgeTone: 'slate',
    },
    {
      id: 'office',
      label: 'Văn phòng 3D',
      mobileLabel: '3D (9 ghế)',
      icon: Box,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2 sm:px-6 lg:px-8">
        {/* Top Row: Brand + Desktop Navigation Tabs + Right Utility Actions */}
        <div className="flex items-center justify-between gap-2">
          {/* Brand Logo + Pack 100 Progress Pill */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E3A5F] text-white shadow-2xs dark:bg-sky-600">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight whitespace-nowrap text-slate-900 sm:text-base dark:text-slate-50">
                Agent Studio
              </span>
              <span
                data-testid="header-pack-progress"
                title="Tiến độ kho video thành phẩm trên tổng Pack 100 tập"
                className="hidden items-center gap-1 rounded-md border border-sky-200 bg-sky-50/90 px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-sky-900 xl:inline-flex dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300"
              >
                <span>Pack {completedVideoCount}/100</span>
              </span>
            </div>
          </div>

          {/* Primary Workspace Navigation Tabs (Desktop & Tablet >= md) */}
          <nav
            role="tablist"
            aria-label="Điều hướng không gian làm việc"
            className="hidden items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-100/70 p-1 md:flex dark:border-slate-800 dark:bg-slate-900/80"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => onChangeTab(tab.id)}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    isSelected
                      ? 'bg-white text-[#1E3A5F] shadow-2xs dark:bg-slate-800 dark:text-sky-400'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold tabular-nums ${
                        tab.badgeTone === 'amber'
                          ? 'bg-amber-500 text-white'
                          : tab.badgeTone === 'emerald'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact Utility Actions */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={onOpenCommandPalette}
              data-testid="btn-open-command-palette"
              aria-label="Mở bảng lệnh nhanh (Ctrl+K)"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/90 px-2.5 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="hidden 2xl:inline">Tìm nhanh...</span>
              <kbd className="hidden rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-slate-500 sm:inline dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                ⌘K
              </kbd>
            </button>

            {/* Open Messages quick jump pill */}
            {openMessageCount > 0 && onJumpToMessages && (
              <button
                type="button"
                onClick={onJumpToMessages}
                data-testid="btn-jump-open-messages"
                title={`${openMessageCount} tin nhắn của Chủ Studio đang chờ phản hồi`}
                className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold whitespace-nowrap text-sky-900 transition-colors hover:bg-sky-100 lg:inline-flex dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-mono">{openMessageCount}</span>
              </button>
            )}

            {/* Brief Intake Drawer Button */}
            <button
              type="button"
              onClick={onOpenBriefDrawer}
              data-testid="btn-open-brief-drawer"
              aria-label="Giao việc mới"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-2.5 text-xs font-semibold whitespace-nowrap text-white shadow-2xs transition-colors hover:bg-[#162d4b] dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Giao việc</span>
              {pendingDispatchCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white/20 px-1 font-mono text-[10px] font-bold">
                  {pendingDispatchCount}
                </span>
              )}
            </button>

            {/* AI Resources Drawer Button */}
            <button
              type="button"
              onClick={onOpenResourceDrawer}
              data-testid="btn-open-resource-drawer"
              aria-label="Mở ngăn Nguồn AI"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  expiringResourceCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              />
              <Activity className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">Nguồn AI</span>
            </button>

            {/* Manual Sync Button */}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              data-testid="btn-refresh-studio"
              aria-label="Đồng bộ dữ liệu Studio"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            {/* Theme Switcher */}
            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="btn-toggle-theme"
              aria-label={
                isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Segmented 5-Column Tab Bar (< md): Zero horizontal scroll on phones */}
        <nav
          role="tablist"
          aria-label="Điều hướng không gian làm việc trên di động"
          className="grid grid-cols-5 gap-1 rounded-lg border border-slate-200/80 bg-slate-100/80 p-1 md:hidden dark:border-slate-800 dark:bg-slate-900/80"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`nav-tab-mobile-${tab.id}`}
                onClick={() => onChangeTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-[11px] font-semibold transition-all ${
                  isSelected
                    ? 'bg-white text-[#1E3A5F] shadow-2xs dark:bg-slate-800 dark:text-sky-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-1">
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {tab.badge !== undefined && (
                    <span
                      className={`inline-flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold tabular-nums ${
                        tab.badgeTone === 'amber'
                          ? 'bg-amber-500 text-white'
                          : tab.badgeTone === 'emerald'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className="truncate">{tab.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
