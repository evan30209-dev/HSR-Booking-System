/**
 * AI 智慧推薦頁頁籤一：1-NN 快速偏好推薦面板（/ai-recommend）
 * 串接：GET /api/stations、GET /api/dates、GET /api/ai/recommend
 * 規範：
 * - /api/ai/recommend 傳入「中文站名」（origin、destination），非 StationID
 * - 顯示辨識結果（Intent、Preference、Similarity、MatchedExample、Notice）供使用者確認
 * - 不將 Similarity 宣稱為模型準確率；點選推薦或候選班次可直接帶入選位頁
 */

import {
  ArrowRight,
  Brain,
  Clock,
  Info,
  Sparkles,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAiRecommend, getDates, getStations } from '../../api';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../common/StatusViews';
import {
  ApiError,
  type AiCandidateTrip,
  type AiRecommendResponse,
  type ServiceDateItem,
  type Station,
} from '../../types';
import {
  formatPrice,
  formatSimilarity,
  formatTime,
  formatTravelMinutes,
} from '../../utils/format';

/** 依 API 手冊第 4.11 節提供的五大偏好快捷範例 */
const QUICK_PREFERENCES = [
  '我想最快到達',
  '最早出發',
  '我想晚一點出發',
  '我想省錢',
  '我希望有更多空位',
] as const;

export function QuickRecommendPanel() {
  const navigate = useNavigate();

  const [stations, setStations] = useState<Station[]>([]);
  const [dates, setDates] = useState<ServiceDateItem[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  // 注意：AI API 使用中文站名
  const [originName, setOriginName] = useState('台北');
  const [destinationName, setDestinationName] = useState('台中');
  const [selectedDate, setSelectedDate] = useState('');
  const [preference, setPreference] = useState('我想最快到達');

  const [result, setResult] = useState<AiRecommendResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{
    message: string;
    code?: string;
    status?: number;
  } | null>(null);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    setMetaError(null);
    try {
      const [stationList, dateList] = await Promise.all([
        getStations(),
        getDates(),
      ]);
      setStations(stationList);
      setDates(dateList);

      const hasTaipei = stationList.some((s) => s.StationName === '台北');
      const hasTaichung = stationList.some((s) => s.StationName === '台中');
      if (!hasTaipei && stationList[0]) {
        setOriginName(stationList[0].StationName);
      }
      if (!hasTaichung && stationList[1]) {
        setDestinationName(stationList[1].StationName);
      }
      if (dateList[0]) {
        setSelectedDate(dateList[0].ServiceDate);
      }
    } catch (err) {
      setMetaError(
        err instanceof ApiError ? err.message : '無法載入車站與日期資料'
      );
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const runRecommend = async (prefOverride?: string) => {
    const activePref = (prefOverride ?? preference).trim();
    if (!activePref) {
      setError({
        message: '請輸入或點選您的乘車偏好。',
        code: 'BAD_REQUEST',
        status: 400,
      });
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await getAiRecommend({
        origin: originName,
        destination: destinationName,
        preference: activePref,
        ...(selectedDate ? { date: selectedDate } : {}),
      });
      setResult(data);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? 'AI 推薦請求失敗',
        code: apiErr?.code,
        status: apiErr?.status || undefined,
      });
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runRecommend();
  };

  const handlePickCandidate = (candidate: AiCandidateTrip) => {
    const query = new URLSearchParams({
      origin_id: String(candidate.OriginStationID),
      destination_id: String(candidate.DestinationStationID),
    });
    navigate(`/trips/${candidate.TripID}/seats?${query.toString()}`, {
      state: {
        tripSummary: {
          TrainNumber: candidate.TrainNumber,
          ServiceDate: candidate.ServiceDate,
          OriginStation: candidate.OriginStation,
          DestinationStation: candidate.DestinationStation,
          DepartureTime: candidate.DepartureTime,
          ArrivalTime: candidate.ArrivalTime,
        },
      },
    });
  };

  if (metaLoading) {
    return <LoadingState message="正在初始化 AI 推薦站點清單..." />;
  }

  if (metaError) {
    return (
      <ErrorState
        title="無法初始化 AI 推薦頁"
        message={metaError}
        onRetry={() => void loadMeta()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 查詢表單卡片 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-hsr-orange">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              AI 智慧班次推薦
            </h1>
            <p className="text-sm text-slate-500">
              透過小型 1-NN 文字分類模型（character n-gram + cosine）將中文乘車偏好對應至五大排序策略。
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label
                htmlFor="ai-origin"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                出發車站（中文站名）
              </label>
              <select
                id="ai-origin"
                value={originName}
                onChange={(e) => setOriginName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              >
                {stations.map((s) => (
                  <option key={s.StationID} value={s.StationName}>
                    {s.StationName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ai-dest"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                到達車站（中文站名）
              </label>
              <select
                id="ai-dest"
                value={destinationName}
                onChange={(e) => setDestinationName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              >
                {stations.map((s) => (
                  <option key={s.StationID} value={s.StationName}>
                    {s.StationName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ai-date"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                乘車日期（選填）
              </label>
              <select
                id="ai-date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              >
                <option value="">自動選取資料庫最早測試日期</option>
                {dates.map((d) => (
                  <option key={d.ServiceDate} value={d.ServiceDate}>
                    {d.ServiceDate}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 快捷偏好晶片 */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-slate-600">
              快速套用偏好語句：
            </span>
            <div className="flex flex-wrap gap-2">
              {QUICK_PREFERENCES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setPreference(preset);
                    void runRecommend(preset);
                  }}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    preference === preset
                      ? 'bg-hsr-orange text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* 自由輸入偏好 */}
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={preference}
              onChange={(e) => setPreference(e.target.value)}
              placeholder="輸入中文乘車偏好，例如：我想晚一點出發、我希望有更多空位..."
              className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Brain className="h-4 w-4" />
              {loading ? '分析中...' : '開始 AI 推薦'}
            </button>
          </div>
        </form>
      </section>

      {/* 結果呈現（Loading / Error / Empty / Success 四狀態） */}
      {loading ? (
        <LoadingState message="正在比對偏好語句並排序可用標準車廂班次..." />
      ) : error ? (
        <ErrorState
          title="AI 推薦無法完成"
          message={error.message}
          code={error.code}
          status={error.status}
          onRetry={() => void runRecommend()}
        />
      ) : !result ? (
        <EmptyState
          title="尚未執行 AI 推薦"
          description="點選上方快捷偏好或輸入乘車需求後，點擊「開始 AI 推薦」查看推薦結果。"
        />
      ) : (
        <div className="space-y-5">
          {/* 模型辨識資訊卡（透明揭露辨識結果，避免誤分類風險） */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <span className="text-xs text-indigo-700">辨識意圖：</span>
                <span className="font-bold">{result.Preference}</span>{' '}
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-xs text-indigo-800">
                  {result.Intent}
                </span>
              </div>
              <div>
                <span className="text-xs text-indigo-700">最接近例句：</span>
                <span className="font-medium">「{result.MatchedExample}」</span>
              </div>
              <div>
                <span className="text-xs text-indigo-700">
                  相似度分數（非準確率）：
                </span>
                <span className="font-mono font-bold">
                  {formatSimilarity(result.Similarity)}
                </span>
              </div>
              <div>
                <span className="text-xs text-indigo-700">查詢日期：</span>
                <span className="font-mono font-semibold">
                  {result.ServiceDate}
                </span>
              </div>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-indigo-800">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {result.Notice}（使用模型：{result.Model}）
              </span>
            </p>
          </div>

          {!result.Recommendation ? (
            <EmptyState
              title="查無符合條件且尚有標準車廂空位的班次"
              description="AI 僅推薦尚有標準車廂空位之班次，請改查其他起迄站或日期。"
            />
          ) : (
            <>
              {/* 首選推薦卡片 */}
              <div className="rounded-2xl border-2 border-hsr-orange bg-white p-5 shadow-sm">
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-hsr-orange-light px-3 py-1 text-xs font-bold text-hsr-orange">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI 首選推薦班次（{result.Preference}）
                </div>
                <CandidateRow
                  candidate={result.Recommendation}
                  onSelect={handlePickCandidate}
                  highlighted
                />
              </div>

              {/* 全部候選班次排序清單 */}
              {result.Candidates.length > 1 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-slate-800">
                    所有候選班次排序（共 {result.Candidates.length} 班）
                  </h2>
                  {result.Candidates.map((cand, index) => (
                    <div
                      key={cand.TripID}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="mb-2 text-xs font-semibold text-slate-400">
                        排序第 {index + 1} 名
                      </div>
                      <CandidateRow
                        candidate={cand}
                        onSelect={handlePickCandidate}
                      />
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

/** 班次候選卡片列（亦供 LLM 助理面板共用） */
export function CandidateRow({
  candidate,
  onSelect,
  highlighted = false,
}: {
  candidate: AiCandidateTrip;
  onSelect: (c: AiCandidateTrip) => void;
  highlighted?: boolean;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
      <div className="flex flex-wrap items-center gap-5">
        <div
          className={`flex flex-col items-center rounded-xl px-3.5 py-2 text-white ${
            highlighted ? 'bg-hsr-orange' : 'bg-slate-800'
          }`}
        >
          <span className="text-[10px] opacity-80">車次</span>
          <span className="font-mono text-lg font-bold">
            {candidate.TrainNumber}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div>
            <div className="text-xl font-bold text-slate-900">
              {formatTime(candidate.DepartureTime)}
            </div>
            <div className="text-xs text-slate-500">
              {candidate.OriginStation}
            </div>
          </div>

          <div className="text-center text-xs text-slate-500">
            <div className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatTravelMinutes(candidate.TravelMinutes)}
            </div>
            <div className="my-1 h-0.5 w-14 bg-slate-300" />
            <div className="text-[11px]">{candidate.ServiceDate}</div>
          </div>

          <div>
            <div className="text-xl font-bold text-slate-900">
              {formatTime(candidate.ArrivalTime)}
            </div>
            <div className="text-xs text-slate-500">
              {candidate.DestinationStation}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-5 border-t border-slate-100 pt-3 md:border-t-0 md:pt-0">
        <div className="flex items-center gap-4 text-sm">
          <div>
            <div className="text-[11px] text-slate-500">標準車廂票價</div>
            <div className="font-bold text-slate-900">
              {formatPrice(candidate.StandardPrice)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">標準車廂餘位</div>
            <div className="inline-flex items-center gap-1 font-bold text-emerald-700">
              <Users className="h-3.5 w-3.5" />
              {candidate.AvailableStandardSeats} 席
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelect(candidate)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-hsr-orange px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark"
        >
          帶入選位
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
