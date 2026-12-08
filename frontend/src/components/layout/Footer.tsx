/**
 * 全站頁尾（Footer）
 * 依 docs/RULES.md 強制標示專題免責聲明，不得宣稱為正式高鐵官網。
 */

import { Link } from 'react-router-dom';
import { PROJECT_DISCLAIMER, USE_MOCK } from '../../api';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <p className="font-semibold text-slate-700">{PROJECT_DISCLAIMER}</p>
          <p className="text-slate-500">
            目前資料來源：
            <span className="font-medium text-slate-700">
              {USE_MOCK
                ? '前端高擬真模擬資料層（VITE_USE_MOCK=true）'
                : '本機 Flask 後端 API（經由 Vite proxy 轉送至 127.0.0.1:5000）'}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-4 text-slate-600">
          <Link to="/about" className="underline-offset-4 hover:underline">
            專題說明與系統狀態
          </Link>
          <Link to="/ai-recommend" className="underline-offset-4 hover:underline">
            AI 推薦說明
          </Link>
        </div>
      </div>
    </footer>
  );
}
