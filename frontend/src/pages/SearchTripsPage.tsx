/**
 * 頁面 1：查詢班次頁（/）
 * 串接：GET /api/stations、GET /api/dates、GET /api/trips
 * 規範：
 * - 乘車日期必須由 /api/dates 動態取得
 * - 下拉選單以整數 StationID 作為 value、StationName 作為顯示文字
 * - 具備 Loading、Empty、Error、Success 四種資料狀態
 */

import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Clock,
  Search,
  Sparkles,
  TrainFront,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getDates, getStations, getTrips } from '../api';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/common/StatusViews';
import {
  ApiError,
  type ServiceDateItem,
  type Station,
  type Trip,
} from '../types';
import {
  formatPrice,
  formatTime,
  formatTravelMinutes,
} from '../utils/format';

export function SearchTripsPage() {
  const navigate = useNavigate();

  // 基礎資料（車站與可查詢日期）
  const [stations, setStations] = useState<Station[]>([]);
  const [dates, setDates] = useState<ServiceDateItem[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<{
    message: string;
    code?: string;
  } | null>(null);

  // 查詢條件
  const [originId, setOriginId] = useState<number>(0);
  const [destinationId, setDestinationId] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<string>('');

  // 班次查詢結果四狀態
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [tripsError, setTripsError] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = useCallback(
    async (date: string, orig: number, dest: number) => {
      if (!date || !orig || !dest) return;
      if (orig === dest) {
        setTripsError({ message: '起站與迄站不可相同，請重新選擇。' });
        setTrips([]);
        setHasSearched(true);
        return;
      }

      setTripsLoading(true);
      setTripsError(null);
      setHasSearched(true);
      try {
        const result = await getTrips({
          date,
          origin_id: orig,
          destination_id: dest,
        });
        setTrips(result);
      } catch (err) {
        const apiErr = err instanceof ApiError ? err : null;
        setTripsError({
          message: apiErr?.message ?? '查詢班次時發生未預期錯誤',
          code: apiErr?.code,
        });
        setTrips([]);
      } finally {
        setTripsLoading(false);
      }
    },
    []
  );

  // 初始化載入車站與可查詢日期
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

      // 預設優先選取「台北」與「台中」（不寫死 ID，以回傳站名尋找，找不到則取前兩站）
      const defaultOrigin =
        stationList.find((s) => s.StationName === '台北') ?? stationList[0];
      const defaultDest =
        stationList.find((s) => s.StationName === '台中') ??
        stationList[Math.min(1, stationList.length - 1)];
      const defaultDate = dateList[0]?.ServiceDate ?? '';

      if (defaultOrigin && defaultDest && defaultDate) {
        setOriginId(defaultOrigin.StationID);
        setDestinationId(defaultDest.StationID);
        setSelectedDate(defaultDate);
        await runSearch(
          defaultDate,
          defaultOrigin.StationID,
          defaultDest.StationID
        );
      }
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setMetaError({
        message: apiErr?.message ?? '無法取得車站或可查詢日期資料',
        code: apiErr?.code,
      });
    } finally {
      setMetaLoading(false);
    }
  }, [runSearch]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const handleSwapStations = () => {
    // 互換起迄站後立即以新方向重新查詢，避免下方結果停留在舊方向
    const newOrigin = destinationId;
    const newDestination = originId;
    setOriginId(newOrigin);
    setDestinationId(newDestination);
    void runSearch(selectedDate, newOrigin, newDestination);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(selectedDate, originId, destinationId);
  };

  const handleSelectTrip = (trip: Trip) => {
    const query = new URLSearchParams({
      origin_id: String(trip.OriginStationID),
      destination_id: String(trip.DestinationStationID),
    });
    navigate(`/trips/${trip.TripID}/seats?${query.toString()}`, {
      state: { trip },
    });
  };

  if (metaLoading) {
    return <LoadingState message="正在載入車站與模擬時刻表日期..." />;
  }

  if (metaError) {
    return (
      <ErrorState
        title="無法初始化查詢表單"
        message={metaError.message}
        code={metaError.code}
        onRetry={() => void loadMeta()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* 頂部查詢區 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">班次時刻查詢</h1>
            <p className="mt-1 text-sm text-slate-500">
              選擇起迄站與模擬乘車日期，查看可訂班次與參考票價。
            </p>
          </div>
          <Link
            to="/ai-recommend"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
          >
            <Sparkles className="h-4 w-4 text-hsr-orange" />
            不知道搭哪班？試試 AI 智慧推薦
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end"
        >
          {/* 起站 */}
          <div className="md:col-span-3">
            <label
              htmlFor="origin-station"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              出發車站（起站）
            </label>
            <select
              id="origin-station"
              value={originId}
              onChange={(e) => setOriginId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
            >
              {stations.map((s) => (
                <option key={s.StationID} value={s.StationID}>
                  {s.StationName}
                </option>
              ))}
            </select>
          </div>

          {/* 互換按鈕 */}
          <div className="flex justify-center md:col-span-1">
            <button
              type="button"
              onClick={handleSwapStations}
              title="對調起迄站"
              aria-label="對調起迄站"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-600 transition hover:border-hsr-orange hover:bg-hsr-orange-light hover:text-hsr-orange"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          {/* 迄站 */}
          <div className="md:col-span-3">
            <label
              htmlFor="destination-station"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              到達車站（迄站）
            </label>
            <select
              id="destination-station"
              value={destinationId}
              onChange={(e) => setDestinationId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
            >
              {stations.map((s) => (
                <option key={s.StationID} value={s.StationID}>
                  {s.StationName}
                </option>
              ))}
            </select>
          </div>

          {/* 乘車日期（動態來自 /api/dates） */}
          <div className="md:col-span-3">
            <label
              htmlFor="service-date"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              乘車日期（模擬時刻表）
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                id="service-date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-9 text-sm font-medium text-slate-800 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              >
                {dates.map((d) => (
                  <option key={d.ServiceDate} value={d.ServiceDate}>
                    {d.ServiceDate}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 查詢按鈕 */}
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={tripsLoading}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Search className="h-4 w-4" />
              {tripsLoading ? '查詢中...' : '查詢班次'}
            </button>
          </div>
        </form>
      </section>

      {/* 班次查詢結果區（含四種狀態） */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-800">查詢結果</h2>
          {hasSearched && !tripsLoading && !tripsError && (
            <span className="text-xs font-medium text-slate-500">
              共找到 {trips.length} 班符合條件的列車
            </span>
          )}
        </div>

        {tripsLoading ? (
          <LoadingState message="正在查詢符合條件之高鐵班次..." />
        ) : tripsError ? (
          <ErrorState
            title="班次查詢失敗"
            message={tripsError.message}
            code={tripsError.code}
            onRetry={() => void runSearch(selectedDate, originId, destinationId)}
          />
        ) : trips.length === 0 ? (
          <EmptyState
            title="此區間與日期目前查無停靠班次"
            description="請確認行駛方向（例如南下可查詢台北→台中，北上可查詢台中→台北）或切換其他模擬日期。"
          />
        ) : (
          <div className="space-y-3">
            {trips.map((trip) => (
              <article
                key={trip.TripID}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-hsr-orange/50 hover:shadow-sm md:flex-row md:items-center"
              >
                <div className="flex flex-wrap items-center gap-5">
                  {/* 車次徽章（保留前導零字串） */}
                  <div className="flex flex-col items-center rounded-xl bg-slate-900 px-3.5 py-2 text-white">
                    <span className="text-[10px] tracking-wider text-slate-300">
                      車次
                    </span>
                    <span className="font-mono text-lg font-bold tracking-wider">
                      {trip.TrainNumber}
                    </span>
                  </div>

                  {/* 起迄時間與行車時間 */}
                  <div className="flex items-center gap-4">
                    <div>
                      <div className="text-2xl font-bold text-slate-900">
                        {formatTime(trip.DepartureTime)}
                      </div>
                      <div className="text-xs font-medium text-slate-500">
                        {trip.OriginStation}
                      </div>
                    </div>

                    <div className="flex flex-col items-center px-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTravelMinutes(trip.TravelMinutes)}
                      </span>
                      <div className="my-1 flex items-center gap-1 text-slate-300">
                        <span className="h-0.5 w-10 bg-slate-300" />
                        <TrainFront className="h-3.5 w-3.5 text-hsr-orange" />
                        <span className="h-0.5 w-10 bg-slate-300" />
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {trip.ServiceDate}
                      </span>
                    </div>

                    <div>
                      <div className="text-2xl font-bold text-slate-900">
                        {formatTime(trip.ArrivalTime)}
                      </div>
                      <div className="text-xs font-medium text-slate-500">
                        {trip.DestinationStation}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 參考票價與前往選位 */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 md:border-t-0 md:pt-0">
                  <div className="flex gap-4 text-right">
                    <div>
                      <div className="text-[11px] text-slate-500">標準車廂</div>
                      <div className="text-base font-bold text-slate-900">
                        {formatPrice(trip.StandardPrice)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-amber-700">商務車廂</div>
                      <div className="text-base font-bold text-amber-800">
                        {formatPrice(trip.BusinessPrice)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectTrip(trip)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-hsr-orange px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark"
                  >
                    選擇座位
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
