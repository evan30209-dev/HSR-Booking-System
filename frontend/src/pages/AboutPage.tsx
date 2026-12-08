/**
 * 頁面 7：專題說明與系統健康檢查頁（/about）
 * 串接：GET /api/health
 * 規範：
 * - 必須明確標示「資工系資料庫系統概論期末專題模擬系統，無真實金流，車次與票價皆為測試資料」
 * - 展示目前模式（Mock / Real Backend）、資料庫健康檢查結果與系統設計規範
 */

import {
  CheckCircle2,
  Database,
  ExternalLink,
  FileText,
  RefreshCw,
  Server,
  ShieldAlert,
  TrainFront,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { PROJECT_DISCLAIMER, USE_MOCK, getHealth } from '../api';
import { ErrorState, LoadingState } from '../components/common/StatusViews';
import { ApiError, type HealthStatus } from '../types';

const API_LIST = [
  { method: 'GET', path: '/api/health', auth: '否', desc: '系統與資料庫健康檢查' },
  { method: 'GET', path: '/api/stations', auth: '否', desc: '12 座高鐵車站清單' },
  { method: 'GET', path: '/api/dates', auth: '否', desc: '動態取得可查詢模擬日期' },
  { method: 'GET', path: '/api/trips', auth: '否', desc: '依日期與起迄站 ID 查詢班次' },
  { method: 'GET', path: '/api/trips/{trip_id}/seats', auth: '否', desc: '查詢指定班次區間 12 節車廂座位' },
  { method: 'POST', path: '/api/register', auth: '否', desc: '註冊新測試會員帳號' },
  { method: 'POST', path: '/api/login', auth: '否', desc: '登入取得短效憑證與會員資料' },
  { method: 'GET', path: '/api/bookings', auth: '是', desc: '查詢本人有效與歷史訂單' },
  { method: 'POST', path: '/api/bookings', auth: '是', desc: '建立單張訂票訂單（SQL Server 計價與佔位）' },
  { method: 'POST', path: '/api/bookings/{booking_id}/cancel', auth: '是', desc: '取消本人訂單並釋放座位' },
  { method: 'GET', path: '/api/ai/recommend', auth: '否', desc: 'AI 智慧班次推薦（傳入中文站名）' },
  { method: 'POST', path: '/api/ai/chat', auth: '否', desc: 'LLM 自然語言高鐵助理（第 12 階段，單次獨立查詢）' },
] as const;

/** 系統架構與資料庫亮點卡片 */
const HIGHLIGHTS = [
  {
    title: 'SQL Server 9 張正規化資料表',
    desc: '以正規化設計拆分會員、車站、班次、座位、訂單與車票等實體，降低資料冗餘。',
    tag: '資料庫',
  },
  {
    title: '3 個預存程序防搜位交易',
    desc: '訂票、取消等操作封裝於交易中，區間座位重疊時回傳 409 SQL_51007。',
    tag: '交易完整性',
  },
  {
    title: '6 個檢視表（Views）',
    desc: '封裝班次、座位、訂單明細等常用查詢，簡化 API 查詢邏輯。',
    tag: '資料庫',
  },
  {
    title: '3 個非叢集覆蓋索引，10 萬筆效能實測',
    desc: '針對高頻查詢建立覆蓋索引，並以 10 萬筆資料進行效能測試比較。',
    tag: '效能',
  },
  {
    title: 'BookingAuditLog 異動稽核 Trigger',
    desc: '訂單異動由 Trigger 自動寫入稽核紀錄，可追溯訂票與取消歷程。',
    tag: '稽核',
  },
  {
    title: 'Python Flask 後端',
    desc: '以 pyodbc 連接 SQL Server，提供 12 支 RESTful API（含第 12 階段 LLM 助理）與短效憑證驗證。',
    tag: '後端',
  },
  {
    title: 'React + TypeScript 前端',
    desc: 'Vite + Tailwind CSS 建置，嚴格型別對應 API 合約，支援手機版 RWD。',
    tag: '前端',
  },
  {
    title: '字元 n-gram + cosine 1-NN AI 推薦',
    desc: '小型文字分類模型將中文偏好對應為最快、最早、最晚、省錢、多空位五種排序。',
    tag: 'AI',
  },
  {
    title: '第 12 階段 Gemini LLM 結構化解析 + SQL Server 事實驗證',
    desc: 'LLM 僅負責自然語言的結構化抽取（站名、日期、偏好），班次與空位由參數化 SQL 查詢驗證。非 RAG，也不讓 LLM 生成 SQL；前端不持有金鑰。',
    tag: 'LLM',
  },
] as const;

/** 交付物定稿連結清單 */
const DELIVERABLES: ReadonlyArray<{
  title: string;
  desc: string;
  href: string;
  actionText: string;
}> = [
  {
    title: '書面報告',
    desc: 'ODF / PDF 專題書面報告',
    href: '/docs/Report.pdf',
    actionText: '檢視書面報告',
  },
  {
    title: '期末簡報',
    desc: 'Slides 期末簡報檔',
    href: '/docs/Slides.pdf',
    actionText: '檢視期末簡報',
  },
  {
    title: '專題海報',
    desc: 'Poster 專題海報',
    href: '/docs/Poster.pdf',
    actionText: '檢視專題海報',
  },
  {
    title: '9 表 ER Diagram',
    desc: '資料庫 9 張資料表實體關聯圖',
    href: '/docs/HSR_ER_Model.png',
    actionText: '檢視 ER 圖',
  },
  {
    title: 'Demo 影片',
    desc: '系統操作展示影片',
    href: 'https://drive.google.com/file/d/1Eek9mXIlRb5atVvazId0MmmlYsB93O7u/view?usp=drive_link',
    actionText: '觀看 Demo 影片',
  },
  {
    title: 'AI 使用報告',
    desc: 'AI 協作開發揭露與分工紀錄',
    href: '/docs/AI_Usage_Report.pdf',
    actionText: '檢視 AI 報告',
  },
  {
    title: 'GitHub Repository',
    desc: '專案原始碼儲存庫',
    href: 'https://github.com/evan30209-dev/HSR-Booking-System',
    actionText: '前往 GitHub',
  },
];

/** 團隊成員與分工（4 人 2x2 卡片） */
const TEAM_MEMBERS = [
  {
    role: '前端開發',
    name: '賴昱誠',
    duty: 'React + TypeScript 介面開發、前後端 API 串接、系統整合與 Demo 實測',
  },
  {
    role: '後端／資料庫開發',
    name: '林子荃',
    duty: 'SQL Server 9 表結構設計、預存程序、Trigger、Flask API 與 AI 推薦模型',
  },
  {
    role: '書面報告',
    name: '吳承濂',
    duty: '專題書面報告撰寫、系統規格整理、AI 使用揭露報告與資料核對',
  },
  {
    role: '專題報告者',
    name: '吳羽程',
    duty: '期末簡報製作、專題海報整合、上台口頭簡報與系統重點說明',
  },
] as const;

export function AboutPage() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(
    null
  );

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getHealth();
      setHealth(data);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? '無法取得系統健康狀態',
        code: apiErr?.code,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <div className="space-y-6">
      {/* 專題免責聲明（強制醒目標示） */}
      <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
          <div>
            <h1 className="text-xl font-bold text-amber-950">專題定位與聲明</h1>
            <p className="mt-2 text-base font-bold text-amber-900">
              {PROJECT_DISCLAIMER}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-amber-800">
              本專案為資訊工程學系「資料庫系統概論」期末專題之本機模擬系統，僅用於展示關聯式資料庫交易完整性、區間座位衝突防護（409
              SQL_51007）、會員憑證驗證與輕量級 AI 偏好分類串接，非台灣高鐵官方網站或實際營運售票服務。
            </p>
          </div>
        </div>
      </section>

      {/* 即時健康檢查（GET /api/health） */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-hsr-orange" />
            <h2 className="text-lg font-bold text-slate-900">
              系統健康檢查（GET /api/health）
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            重新檢測
          </button>
        </div>

        {loading ? (
          <LoadingState message="正在檢測 /api/health 端點狀態..." />
        ) : error ? (
          <ErrorState
            title="健康檢查連線失敗"
            message={error.message}
            code={error.code}
            onRetry={() => void loadHealth()}
          />
        ) : health ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="資料庫名稱" value={health.DatabaseName} />
            <StatCard label="車站總數（Stations）" value={`${health.Stations} 站`} />
            <StatCard label="模擬班次數（Trips）" value={`${health.Trips} 班`} />
            <StatCard label="座位池總席數（Seats）" value={`${health.Seats} 席`} />
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <Server className="h-4 w-4 text-slate-500" />
          <span>
            目前前端運作模式：
            <strong className="text-slate-900">
              {USE_MOCK
                ? 'VITE_USE_MOCK=true（前端高擬真假資料層）'
                : 'VITE_USE_MOCK=false（經由 Vite proxy 轉送至 http://127.0.0.1:5000）'}
            </strong>
          </span>
        </div>
      </section>

      {/* 車廂座位與系統規則摘要 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <TrainFront className="h-5 w-5 text-hsr-orange" />
          <h2 className="text-lg font-bold text-slate-900">
            模擬列車車廂與規則說明
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-slate-600">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>12 節車廂、每車 10 排</strong>：第 1–5 與 7–12
              車為標準車廂（A, B, C | 走道 | D, E，3+2 配置，每車 50 席）；第 6
              車為商務車廂（無 B 座，A, C | 走道 | D, E，2+2 配置，每車 40 席）。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>區間座位管理</strong>：同座位在不重疊區間可分段售出；若同座區間重疊下單，後端交易回傳
              <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
                409 SQL_51007
              </code>
              。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>憑證安全與錯誤處理</strong>：登入憑證效期 3600
              秒，任一受保護 API 回傳 401 即刻清除本機登入狀態並導回登入頁。
            </span>
          </li>
        </ul>
      </section>

      {/* 11 支 API 合約總覽表 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-bold text-slate-900">
          已整合之 12 支功能 API 合約
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-4">方法</th>
                <th className="py-2 pr-4">相對路徑</th>
                <th className="py-2 pr-4">需登入</th>
                <th className="py-2">功能說明</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {API_LIST.map((item) => (
                <tr key={`${item.method}-${item.path}`}>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${
                        item.method === 'GET'
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {item.method}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">
                    {item.path}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-600">
                    {item.auth}
                  </td>
                  <td className="py-2.5 text-slate-700">{item.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 系統架構與資料庫亮點 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-5 w-5 text-hsr-orange" />
          <h2 className="text-lg font-bold text-slate-900">
            系統架構與資料庫亮點
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <span className="rounded-full bg-hsr-orange-light px-2 py-0.5 text-[11px] font-semibold text-hsr-orange">
                {item.tag}
              </span>
              <h3 className="mt-2 text-sm font-bold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 專題簡報與文件專區 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <FileText className="h-5 w-5 text-hsr-orange" />
          <h2 className="text-lg font-bold text-slate-900">專題簡報與文件專區</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DELIVERABLES.map((item) => (
            <div
              key={item.title}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-hsr-orange/40 hover:bg-white"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1 break-words text-xs text-slate-600">
                  {item.desc}
                </p>
              </div>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg bg-hsr-orange px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-hsr-orange-dark"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {item.actionText}
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* 團隊成員與分工 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-5 w-5 text-hsr-orange" />
          <h2 className="text-lg font-bold text-slate-900">團隊成員與分工</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {TEAM_MEMBERS.map((m) => (
            <div
              key={m.role}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="text-xs font-semibold text-hsr-orange">{m.role}</div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {m.name}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {m.duty}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-base font-bold text-slate-900">{value}</div>
    </div>
  );
}
