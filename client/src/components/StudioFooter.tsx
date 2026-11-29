import { useState } from 'react';
import { BookOpen, ChevronRight, ShieldCheck } from 'lucide-react';
import {
  ACTION_MAPPINGS,
  STUDIO_HARD_RULES,
  STUDIO_WORKFLOW_STEPS,
} from '../data/studioData';
import { PopupModal } from './SlideDrawer';

export function StudioFooter() {
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  return (
    <>
      <footer className="mt-10 border-t border-slate-200/80 bg-white/70 dark:border-slate-800/80 dark:bg-slate-950/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
          <span>Agent Studio · 9 ghế AI chuyên trách</span>

          <button
            type="button"
            onClick={() => setIsGuideOpen(true)}
            data-testid="btn-open-studio-guide"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-[#1E3A5F] dark:text-slate-300 dark:hover:text-sky-400"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quy trình 6 bước &amp; 4 Luật QA</span>
          </button>
        </div>
      </footer>

      <PopupModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        title="Quy trình sản xuất, 4 Luật QA & 15 Action"
        subtitle="Tài liệu tra cứu nhanh chuẩn điều phối Agent Studio"
        maxWidthClass="max-w-4xl"
        testId="studio-guide-modal"
      >
        <div className="space-y-5">
          {/* 6-step workflow */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h3 className="text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-300">
              Quy trình 6 bước
            </h3>
            <ol className="mt-2.5 flex flex-wrap items-center gap-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {STUDIO_WORKFLOW_STEPS.map((step, idx) => (
                <li key={step} className="inline-flex items-center">
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    {idx + 1}.
                  </span>
                  <span className="ml-1 font-medium text-slate-800 dark:text-slate-200">
                    {step}
                  </span>
                  {idx < STUDIO_WORKFLOW_STEPS.length - 1 && (
                    <ChevronRight
                      className="mx-1.5 h-3.5 w-3.5 text-slate-400"
                      aria-hidden="true"
                    />
                  )}
                </li>
              ))}
            </ol>
          </div>

          {/* 4 Hard Rules */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5">
              <ShieldCheck
                className="h-4 w-4 text-[#1E3A5F] dark:text-sky-400"
                aria-hidden="true"
              />
              <h3 className="text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-300">
                4 Luật sản xuất cứng
              </h3>
            </div>
            <ul className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs text-slate-700 sm:grid-cols-2 dark:text-slate-300">
              {STUDIO_HARD_RULES.map((rule) => (
                <li key={rule.code} className="flex flex-col gap-0.5">
                  <code className="font-mono text-[11px] font-bold text-[#1E3A5F] dark:text-sky-400">
                    {rule.code}
                  </code>
                  <span>{rule.text}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* 12 Action Reference Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              Bảng ánh xạ 15 Action hệ thống
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                <thead className="bg-slate-50/60 text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Action</th>
                    <th className="px-3 py-2 font-semibold">Nhóm</th>
                    <th className="px-3 py-2 font-semibold">Tham số</th>
                    <th className="px-3 py-2 font-semibold">Tác dụng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white text-slate-700 dark:divide-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  {ACTION_MAPPINGS.map((row) => (
                    <tr key={row.action}>
                      <td className="px-3 py-2 font-mono font-semibold text-[#1E3A5F] whitespace-nowrap dark:text-sky-400">
                        {row.action}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] uppercase whitespace-nowrap">
                        {row.group}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap dark:text-slate-400">
                        {row.params}
                      </td>
                      <td className="px-3 py-2">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </PopupModal>
    </>
  );
}
