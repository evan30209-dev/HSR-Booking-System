/**
 * 全站共用資料狀態元件（Loading / Empty / Error）
 * 依 docs/RULES.md：所有資料頁面皆須具備 Loading、Empty、Error、Success 四種狀態。
 */

import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

interface LoadingStateProps {
  message?: string;
}

/** 載入中狀態 */
export function LoadingState({
  message = '資料載入中，請稍候...',
}: LoadingStateProps) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs"
    >
      <Loader2 className="mb-3 h-8 w-8 animate-spin text-hsr-orange" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}

interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
}

/** 查無資料狀態 */
export function EmptyState({
  title = '查無符合條件的資料',
  description = '請嘗試調整查詢條件、起迄站或乘車日期後再試。',
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  code?: string;
  /** HTTP 狀態碼（有值時與錯誤碼一同顯示，例如「HTTP 400 · BAD_REQUEST」） */
  status?: number;
  onRetry?: () => void;
  extraAction?: ReactNode;
}

/** 錯誤提示狀態（優先呈現後端 json.error 文字） */
export function ErrorState({
  title = '發生錯誤',
  message,
  code,
  status,
  onRetry,
  extraAction,
}: ErrorStateProps) {
  const badge = [status ? `HTTP ${status}` : null, code ?? null]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50/70 px-6 py-10 text-center"
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-red-800">{title}</h3>
      <p className="mt-1 max-w-lg text-sm font-medium text-red-700">{message}</p>
      {badge && (
        <span className="mt-2 inline-block rounded-full bg-red-100 px-2.5 py-0.5 font-mono text-xs text-red-700">
          {badge}
        </span>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
          >
            <RefreshCw className="h-4 w-4" />
            重新整理
          </button>
        )}
        {extraAction}
      </div>
    </div>
  );
}
