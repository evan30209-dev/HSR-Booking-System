/**
 * 頁面 3：車廂選位頁（/trips/:tripId/seats?origin_id=...&destination_id=...）
 * 串接：GET /api/trips/{trip_id}/seats
 * 規範：
 * - 共 12 節車廂、每車 10 排
 * - 第 1–5 與 7–12 車為標準車廂（A, B, C | 走道 | D, E，3+2 配置）
 * - 第 6 車為商務車廂（無 B 座，A, C | 走道 | D, E，2+2 配置）
 * - 僅可點選 Available === true 之座位，並提供重新整理即時座位按鈕
 */

import {
  ArrowLeft,
  ArrowRight,
  Crown,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { getDates, getStations, getTripSeats, getTrips } from '../api';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/common/StatusViews';
import {
  ApiError,
  type SeatItem,
  type Station,
  type Trip,
  type TripSeatsResponse,
} from '../types';
import { formatPrice, formatTime } from '../utils/format';
import {
  ROWS_PER_CAR,
  getCarColumns,
  isBusinessCar,
  summarizeCarAvailability,
} from '../utils/seatLayout';

interface SeatLocationState {
  trip?: Trip;
  tripSummary?: {
    TrainNumber: string;
    ServiceDate: string;
    OriginStation: string;
    DestinationStation: string;
    DepartureTime: string;
    ArrivalTime: string;
  };
  conflictNotice?: string;
}

export function SeatSelectionPage() {
  const { tripId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as SeatLocationState | null) ?? null;

  const numericTripId = Number(tripId);
  const originId = Number(searchParams.get('origin_id'));
  const destinationId = Number(searchParams.get('destination_id'));

  const [seatData, setSeatData] = useState<TripSeatsResponse | null>(null);
  const [stations, setStations] = useState<Station[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(
    null
  );

  const [activeCar, setActiveCar] = useState<number>(1);
  const [selectedSeat, setSelectedSeat] = useState<SeatItem | null>(null);

  // 若網址直接開啟或由衝突導回而未帶入班次資訊，從 /api/dates + /api/trips 反查車次與日期
  const [lookupTrip, setLookupTrip] = useState<Trip | null>(null);
  const hasPassedTripInfo = Boolean(
    locationState?.trip ?? locationState?.tripSummary
  );

  useEffect(() => {
    if (hasPassedTripInfo || !numericTripId || !originId || !destinationId) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const dateList = await getDates();
        for (const d of dateList) {
          const list = await getTrips({
            date: d.ServiceDate,
            origin_id: originId,
            destination_id: destinationId,
          });
          const found = list.find((t) => t.TripID === numericTripId);
          if (found) {
            if (!cancelled) setLookupTrip(found);
            return;
          }
        }
      } catch {
        // 反查失敗不影響選位，僅缺少車次顯示
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hasPassedTripInfo, numericTripId, originId, destinationId]);

  const tripInfo = locationState?.trip ?? lookupTrip ?? undefined;

  const loadSeats = useCallback(async () => {
    if (!numericTripId || !originId || !destinationId) {
      setError({
        message: '網址缺少必要的班次或起迄站參數，請返回查詢班次頁重新選擇。',
        code: 'BAD_REQUEST',
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setSelectedSeat(null);
    try {
      const [seatsRes, stationList] = await Promise.all([
        getTripSeats(numericTripId, {
          origin_id: originId,
          destination_id: destinationId,
        }),
        getStations(),
      ]);
      setSeatData(seatsRes);
      setStations(stationList);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? '載入座位圖時發生錯誤',
        code: apiErr?.code,
      });
      setSeatData(null);
    } finally {
      setLoading(false);
    }
  }, [numericTripId, originId, destinationId]);

  useEffect(() => {
    void loadSeats();
  }, [loadSeats]);

  const carSummaries = useMemo(
    () => (seatData ? summarizeCarAvailability(seatData.Seats) : []),
    [seatData]
  );

  /** 目前車廂的座位索引表（以 SeatNumber 對應 SeatItem） */
  const activeCarSeatMap = useMemo(() => {
    const map = new Map<string, SeatItem>();
    if (!seatData) return map;
    for (const s of seatData.Seats) {
      if (s.CarNumber === activeCar) {
        map.set(s.SeatNumber, s);
      }
    }
    return map;
  }, [seatData, activeCar]);

  const originName =
    tripInfo?.OriginStation ??
    locationState?.tripSummary?.OriginStation ??
    stations.find((s) => s.StationID === originId)?.StationName ??
    `車站 #${originId}`;

  const destName =
    tripInfo?.DestinationStation ??
    locationState?.tripSummary?.DestinationStation ??
    stations.find((s) => s.StationID === destinationId)?.StationName ??
    `車站 #${destinationId}`;

  const trainNumber =
    tripInfo?.TrainNumber ?? locationState?.tripSummary?.TrainNumber;
  const serviceDate =
    tripInfo?.ServiceDate ?? locationState?.tripSummary?.ServiceDate;
  const depTime =
    tripInfo?.DepartureTime ?? locationState?.tripSummary?.DepartureTime;
  const arrTime =
    tripInfo?.ArrivalTime ?? locationState?.tripSummary?.ArrivalTime;

  const selectedPrice = useMemo(() => {
    if (!selectedSeat || !seatData) return null;
    return selectedSeat.SeatClass === '商務車廂'
      ? seatData.BusinessPrice
      : seatData.StandardPrice;
  }, [selectedSeat, seatData]);

  const handleProceedToConfirm = () => {
    if (!selectedSeat || !seatData || !selectedPrice) return;
    navigate('/booking/confirm', {
      state: {
        tripId: seatData.TripID,
        originId: seatData.OriginStationID,
        destinationId: seatData.DestinationStationID,
        originName,
        destinationName: destName,
        trainNumber,
        serviceDate,
        departureTime: depTime,
        arrivalTime: arrTime,
        seat: selectedSeat,
        estimatedPrice: selectedPrice,
      },
    });
  };

  if (loading) {
    return <LoadingState message="正在載入 12 節車廂即時座位狀態..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="無法載入座位資料"
        message={error.message}
        code={error.code}
        onRetry={() => void loadSeats()}
        extraAction={
          <Link
            to="/"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            返回班次查詢
          </Link>
        }
      />
    );
  }

  if (!seatData || seatData.Seats.length === 0) {
    return (
      <EmptyState
        title="此班次目前無可顯示的座位資料"
        description="請返回班次查詢頁選擇其他班次。"
        action={
          <Link
            to="/"
            className="rounded-lg bg-hsr-orange px-4 py-2 text-sm font-semibold text-white hover:bg-hsr-orange-dark"
          >
            返回班次查詢
          </Link>
        }
      />
    );
  }

  const columns = getCarColumns(activeCar);
  const business = isBusinessCar(activeCar);

  return (
    <div className="space-y-6">
      {/* 若由 409 SQL_51007 衝突導回，顯示提醒橫幅 */}
      {locationState?.conflictNotice && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          {locationState.conflictNotice}（已為您重新載入最新座位狀態）
        </div>
      )}

      {/* 行程摘要與工具列 */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="space-y-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-hsr-orange"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回重新查詢班次
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            {trainNumber && (
              <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-sm font-bold text-white">
                {trainNumber} 車次
              </span>
            )}
            <h1 className="text-xl font-bold text-slate-900">
              {originName} → {destName}
            </h1>
            {serviceDate && (
              <span className="text-sm text-slate-500">{serviceDate}</span>
            )}
            {depTime && arrTime && (
              <span className="font-mono text-sm font-semibold text-slate-700">
                {formatTime(depTime)} - {formatTime(arrTime)}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            全列車剩餘空位合計：
            <span className="font-bold text-emerald-700">
              {seatData.TotalAvailable}
            </span>{' '}
            席｜標準車廂 {formatPrice(seatData.StandardPrice)}｜第 6 車商務車廂{' '}
            {formatPrice(seatData.BusinessPrice)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSeats()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新整理座位
        </button>
      </section>

      {/* 12 節車廂選擇列 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">
            選擇車廂（共 12 節；第 6 車為商務車廂 2+2 無 B 座）
          </h2>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white" />
              可選擇
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded bg-hsr-orange" />
              已選取
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3.5 w-3.5 rounded bg-slate-200" />
              已佔用
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
          {carSummaries.map((car) => {
            const isActive = car.carNumber === activeCar;
            const isBiz = isBusinessCar(car.carNumber);
            return (
              <button
                key={car.carNumber}
                type="button"
                onClick={() => setActiveCar(car.carNumber)}
                className={`flex cursor-pointer flex-col items-center rounded-xl border px-2 py-2.5 text-center transition ${
                  isActive
                    ? isBiz
                      ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                      : 'border-hsr-orange bg-hsr-orange text-white shadow-xs'
                    : isBiz
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-0.5 text-xs font-bold">
                  {isBiz && <Crown className="h-3 w-3" />}第 {car.carNumber} 車
                </span>
                <span
                  className={`mt-0.5 text-[10px] ${
                    isActive ? 'text-white/90' : 'text-slate-500'
                  }`}
                >
                  {isBiz ? '商務' : '標準'} · 餘 {car.availableCount}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 車廂平面座位圖 + 側邊已選座位摘要 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          className={`rounded-2xl border p-5 shadow-xs lg:col-span-8 ${
            business
              ? 'border-amber-200 bg-amber-50/30'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                第 {activeCar} 車廂 — {business ? '商務車廂' : '標準車廂'}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  business
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {business ? '2+2 配置（無 B 座）' : '3+2 配置（A,B,C | D,E）'}
              </span>
            </div>
            <span className="text-xs font-semibold text-slate-600">
              {business
                ? formatPrice(seatData.BusinessPrice)
                : formatPrice(seatData.StandardPrice)}
            </span>
          </div>

          {/* 欄標題 */}
          <div className="mx-auto max-w-md space-y-2">
            <div className="flex items-center justify-between px-1 text-center text-xs font-bold text-slate-400">
              <div className="w-8">排</div>
              <div className="flex flex-1 justify-center gap-2">
                {columns.left.map((col) => (
                  <div key={col} className="w-11">
                    {col}
                  </div>
                ))}
              </div>
              <div className="w-10 shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-400">
                走道
              </div>
              <div className="flex flex-1 justify-center gap-2">
                {columns.right.map((col) => (
                  <div key={col} className="w-11">
                    {col}
                  </div>
                ))}
              </div>
            </div>

            {/* 第 1 ~ 10 排 */}
            {Array.from({ length: ROWS_PER_CAR }, (_, i) => i + 1).map(
              (rowNum) => (
                <div
                  key={rowNum}
                  className="flex items-center justify-between rounded-xl bg-white/80 px-1 py-1.5"
                >
                  <div className="w-8 text-center font-mono text-xs font-bold text-slate-500">
                    {rowNum}
                  </div>

                  {/* 左側座位 */}
                  <div className="flex flex-1 justify-center gap-2">
                    {columns.left.map((col) => {
                      const seatKey = `${rowNum}${col}`;
                      const seat = activeCarSeatMap.get(seatKey);
                      return (
                        <SeatButton
                          key={seatKey}
                          seat={seat}
                          label={seatKey}
                          isSelected={selectedSeat?.SeatID === seat?.SeatID}
                          isBusiness={business}
                          onSelect={setSelectedSeat}
                        />
                      );
                    })}
                  </div>

                  {/* 走道 */}
                  <div className="w-10 text-center text-[10px] text-slate-300">
                    |
                  </div>

                  {/* 右側座位 */}
                  <div className="flex flex-1 justify-center gap-2">
                    {columns.right.map((col) => {
                      const seatKey = `${rowNum}${col}`;
                      const seat = activeCarSeatMap.get(seatKey);
                      return (
                        <SeatButton
                          key={seatKey}
                          seat={seat}
                          label={seatKey}
                          isSelected={selectedSeat?.SeatID === seat?.SeatID}
                          isBusiness={business}
                          onSelect={setSelectedSeat}
                        />
                      );
                    })}
                  </div>
                </div>
              )
            )}
          </div>
        </section>

        {/* 右側已選座位確認卡 */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">訂票選位摘要</h3>

            {!selectedSeat ? (
              <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                請從左側車廂座位圖點選一個「可選擇」的座位（每次訂票建立 1 筆訂單與 1 張車票）。
              </p>
            ) : (
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">乘車區間</dt>
                  <dd className="font-semibold text-slate-900">
                    {originName} → {destName}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">選擇車廂</dt>
                  <dd className="font-semibold text-slate-900">
                    第 {selectedSeat.CarNumber} 車（{selectedSeat.SeatClass}）
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">座位號碼</dt>
                  <dd className="font-mono text-base font-bold text-hsr-orange">
                    {selectedSeat.SeatNumber}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2.5">
                  <dt className="text-slate-500">預估票價</dt>
                  <dd className="text-lg font-bold text-slate-900">
                    {selectedPrice ? formatPrice(selectedPrice) : '-'}
                  </dd>
                </div>
              </dl>
            )}

            <button
              type="button"
              disabled={!selectedSeat}
              onClick={handleProceedToConfirm}
              className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange px-4 py-3 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              下一步：填寫乘客與確認訂票
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              ※ 系統將依區間進行座位佔用檢查，實際佔位與票價均以後端訂票交易回傳結果為準。
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SeatButton({
  seat,
  label,
  isSelected,
  isBusiness,
  onSelect,
}: {
  seat: SeatItem | undefined;
  label: string;
  isSelected: boolean;
  isBusiness: boolean;
  onSelect: (seat: SeatItem) => void;
}) {
  if (!seat) {
    return (
      <div className="flex h-10 w-11 items-center justify-center rounded-lg border border-dashed border-slate-200 text-[10px] text-slate-300">
        --
      </div>
    );
  }

  const available = seat.Available;

  return (
    <button
      type="button"
      disabled={!available}
      onClick={() => onSelect(seat)}
      title={
        available
          ? `第 ${seat.CarNumber} 車 ${seat.SeatNumber}（可選）`
          : `第 ${seat.CarNumber} 車 ${seat.SeatNumber}（已佔用）`
      }
      className={`flex h-10 w-11 items-center justify-center rounded-lg border font-mono text-xs font-bold transition ${
        !available
          ? 'cursor-not-allowed border-slate-200 bg-slate-200 text-slate-400 line-through'
          : isSelected
            ? 'cursor-pointer border-hsr-orange bg-hsr-orange text-white shadow-sm ring-2 ring-hsr-orange/30'
            : isBusiness
              ? 'cursor-pointer border-amber-300 bg-white text-amber-900 hover:border-amber-500 hover:bg-amber-50'
              : 'cursor-pointer border-slate-300 bg-white text-slate-700 hover:border-hsr-orange hover:bg-hsr-orange-light hover:text-hsr-orange'
      }`}
    >
      {label}
    </button>
  );
}
