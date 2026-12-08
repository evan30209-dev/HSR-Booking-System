/**
 * AI 智慧推薦頁頁籤二：LLM 自然語言高鐵助理（POST /api/ai/chat）
 * 規範（docs/12_LLM_API.md、docs/RULES.md）：
 * - 單次獨立查詢（不保存聊天歷史），訊息 1–300 UTF-16 字元
 * - 送出中鎖定按鈕防連點；逾時（30 秒）與 429/502/503 不自動重送
 * - Reply 一律以純文字渲染，禁止 dangerouslySetInnerHTML
 * - 僅 Status === 'recommended' 且 Recommendation 非空時，才顯示班次卡片與「前往選位」
 * - 前端不持有任何 Gemini 金鑰，亦不使用 VITE_ 金鑰變數
 */

import { Bot, Info, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { USE_MOCK, chatWithAi } from '../../api';
import { EmptyState, ErrorState, LoadingState } from '../common/StatusViews';
import {
  ApiError,
  type AiCandidateTrip,
  type AiChatResponse,
  type AiChatStatus,
} from '../../types';
import { CandidateRow } from './QuickRecommendPanel';

const MAX_LENGTH = 300;

/** 範例語句（涵蓋 recommended、no_service、clarify 情境） */
const EXAMPLES = [
  '台北到台中，我想搭最早的車',
  '2099-01-01 從台北到台中',
  '我想從台北搭高鐵，但還沒決定目的地',
  '台中到台北，我想省錢',
] as const;

const STATUS_META: Record<AiChatStatus, { label: string; className: string }> = {
  recommended: { label: '推薦成功', className: 'bg-emerald-100 text-emerald-800' },
  clarify: { label: '需要補充資訊', className: 'bg-amber-100 text-amber-900' },
  no_service: { label: '查無班次', className: 'bg-slate-200 text-slate-700' },
  help: { label: '使用說明', className: 'bg-sky-100 text-sky-800' },
  unsupported: { label: '不支援的請求', className: 'bg-rose-100 text-rose-800' },
};

/** 依錯誤碼提供使用者可理解的處置建議 */
function errorHint(code?: string, status?: number): string | null {
  switch (code) {
    case 'LLM_QUOTA':
    case 'LLM_BUSY':
      return '額度、速率或後端並行上限已達，請稍候片刻再手動重送（系統不會自動重送）。';
    case 'LLM_NOT_CONFIGURED':
    case 'LLM_CONFIG':
      return '後端尚未設定 Gemini 金鑰、模型不可用或設定有誤，請通知後端組員處理。';
    case 'LLM_NETWORK':
    case 'CLIENT_TIMEOUT':
      return '連線或回應逾時，請檢查網路與後端狀態後再手動重送。';
    case 'LLM_UPSTREAM':
    case 'LLM_BAD_RESPONSE':
      return '上游 LLM 服務錯誤或回應無法解析，請稍後再試。';
    default:
      return status === 400 ? '請確認訊息長度介於 1 至 300 字元。' : null;
  }
}

export function LlmChatPanel() {
  const navigate = useNavigate();

  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiChatResponse | null>(null);
  const [error, setError] = useState<{
    message: string;
    code?: string;
    status?: number;
  } | null>(null);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (loading) return; // 防連點
    if (trimmed.length < 1 || text.length > MAX_LENGTH) {
      setError({
        message: `訊息長度須介於 1 至 ${MAX_LENGTH} 字元`,
        code: 'BAD_REQUEST',
        status: 400,
      });
      setResult(null);
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await chatWithAi(trimmed));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? 'LLM 助理請求失敗',
        code: apiErr?.code,
        status: apiErr?.status || undefined,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(message);
  };

  const handleSelect = (trip: AiCandidateTrip) => {
    const query = new URLSearchParams({
      origin_id: String(trip.OriginStationID),
      destination_id: String(trip.DestinationStationID),
    });
    navigate(`/trips/${trip.TripID}/seats?${query.toString()}`, {
      state: {
        tripSummary: {
          TrainNumber: trip.TrainNumber,
          ServiceDate: trip.ServiceDate,
          OriginStation: trip.OriginStation,
          DestinationStation: trip.DestinationStation,
          DepartureTime: trip.DepartureTime,
          ArrivalTime: trip.ArrivalTime,
        },
      },
    });
  };

  const showTrips =
    result?.Status === 'recommended' && result.Recommendation !== null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              LLM 自然語言高鐵助理
            </h2>
            <p className="text-sm text-slate-500">
              LLM 負責語意結構化解析，班次與座位事實由 SQL Server 驗證；每次為獨立查詢，不保存聊天歷史，也不會代為訂票。
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label
            htmlFor="llm-message"
            className="block text-xs font-semibold text-slate-600"
          >
            請用一句話描述需求（請勿輸入個資、密碼或金鑰）
          </label>
          <textarea
            id="llm-message"
            value={message}
            maxLength={MAX_LENGTH}
            rows={3}
            disabled={loading}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="例如：台北到台中，我想搭最早的車"
            className="w-full resize-none rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none disabled:bg-slate-100"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={`text-xs ${
                message.length >= MAX_LENGTH ? 'text-red-600' : 'text-slate-500'
              }`}
            >
              {message.length} / {MAX_LENGTH} 字
            </span>
            <button
              type="submit"
              disabled={loading || message.trim().length === 0}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {loading ? '助理思考中，請勿重複送出...' : '送出詢問'}
            </button>
          </div>
        </form>

        <div className="mt-4">
          <span className="mb-2 block text-xs font-semibold text-slate-600">
            範例語句（點選即帶入並送出）：
          </span>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={loading}
                onClick={() => {
                  setMessage(ex);
                  void submit(ex);
                }}
                className="cursor-pointer rounded-full bg-slate-100 px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {ex}
              </button>
            ))}
          </div>
          {USE_MOCK && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              [Mock 測試] 輸入「模擬429」、「模擬503」、「模擬502」可測試對應錯誤畫面；輸入「怎麼用」可測試 help，「幫我訂票」可測試 unsupported。
            </p>
          )}
        </div>
      </section>

      {loading ? (
        <LoadingState message="LLM 助理正在解析您的需求並查詢資料庫（最長等待 30 秒）..." />
      ) : error ? (
        <ErrorState
          title="LLM 助理無法完成請求"
          message={error.message}
          code={error.code}
          status={error.status}
          extraAction={
            errorHint(error.code, error.status) ? (
              <p className="max-w-lg text-xs text-red-700">
                {errorHint(error.code, error.status)}
              </p>
            ) : undefined
          }
        />
      ) : !result ? (
        <EmptyState
          title="尚未向 LLM 助理提問"
          description="輸入一句話或點選上方範例語句，助理會回覆解析結果與推薦班次。"
        />
      ) : (
        <div className="space-y-5">
          {/* 回覆區：純文字渲染 */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_META[result.Status].className}`}
              >
                {STATUS_META[result.Status].label}（{result.Status}）
              </span>
              <span className="text-xs text-indigo-800">
                模型：<span className="font-mono">{result.Model}</span>
              </span>
              <span className="text-xs text-indigo-800">
                資料來源：<span className="font-mono">{result.Source}</span>
              </span>
            </div>

            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
              {result.Reply}
            </p>

            {(result.OriginStation || result.ServiceDate || result.Preference) && (
              <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-indigo-800">
                {result.OriginStation && (
                  <div>
                    <dt className="inline">辨識區間：</dt>
                    <dd className="inline font-semibold">
                      {result.OriginStation}
                      {result.DestinationStation
                        ? ` → ${result.DestinationStation}`
                        : ''}
                    </dd>
                  </div>
                )}
                {result.Preference && (
                  <div>
                    <dt className="inline">偏好：</dt>
                    <dd className="inline font-semibold">{result.Preference}</dd>
                  </div>
                )}
                {result.ServiceDate && (
                  <div>
                    <dt className="inline">查詢日期：</dt>
                    <dd className="inline font-mono font-semibold">
                      {result.ServiceDate}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {result.AvailableDates.length > 0 && !showTrips && (
              <p className="mt-2 text-xs text-indigo-800">
                可查詢日期：{result.AvailableDates.join('、')}
              </p>
            )}

            <p className="mt-3 flex items-start gap-1.5 text-xs text-indigo-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{result.Notice}</span>
            </p>
          </div>

          {/* 僅 recommended 且有 Recommendation 才顯示班次與選位按鈕 */}
          {showTrips && result.Recommendation && (
            <>
              <div className="rounded-2xl border-2 border-hsr-orange bg-white p-5 shadow-sm">
                <div className="mb-3 inline-flex rounded-full bg-hsr-orange-light px-3 py-1 text-xs font-bold text-hsr-orange">
                  LLM 助理推薦班次
                </div>
                <CandidateRow
                  candidate={result.Recommendation}
                  onSelect={handleSelect}
                  highlighted
                />
              </div>

              {result.Candidates.length > 1 && (
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-slate-800">
                    候選班次（共 {result.Candidates.length} 班）
                  </h3>
                  {result.Candidates.map((cand, index) => (
                    <div
                      key={cand.TripID}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="mb-2 text-xs font-semibold text-slate-400">
                        排序第 {index + 1} 名
                      </div>
                      <CandidateRow candidate={cand} onSelect={handleSelect} />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
