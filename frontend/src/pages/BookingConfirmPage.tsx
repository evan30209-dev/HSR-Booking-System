/**
 * 頁面 4：訂票確認頁（/booking/confirm，受 ProtectedRoute 保護）
 * 串接：POST /api/bookings
 * 規範：
 * - 前端不傳 Price，由後端 SQL Server 計算
 * - 送出中鎖定按鈕防連點
 * - 遇 409 SQL_51007 提示座位已被訂走並提供返回選位頁刷新座位
 * - 遇 503 或網路中斷不自動重送，引導至「我的訂單」確認交易狀態
 * - 在 VITE_USE_MOCK=true 時提供「模擬他人搶先訂走（409 SQL_51007）」測試勾選框
 */

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Ticket,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  USE_MOCK,
  createBooking,
  setMockConflictSimulation,
} from '../api';
import { EmptyState } from '../components/common/StatusViews';
import { useAuth } from '../context/AuthContext';
import {
  ApiError,
  type CreateBookingResponse,
  type SeatItem,
} from '../types';
import { formatPrice, formatTime } from '../utils/format';

export interface BookingDraftState {
  tripId: number;
  originId: number;
  destinationId: number;
  originName: string;
  destinationName: string;
  trainNumber?: string;
  serviceDate?: string;
  departureTime?: string;
  arrivalTime?: string;
  seat: SeatItem;
  estimatedPrice: string;
}

export function BookingConfirmPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const draft = (location.state as BookingDraftState | null) ?? null;

  const [passengerName, setPassengerName] = useState(user?.UserName ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    message: string;
    code?: string;
    status?: number;
  } | null>(null);
  const [bookingResult, setBookingResult] =
    useState<CreateBookingResponse | null>(null);

  // 僅在 Mock 模式提供 409 SQL_51007 搶票衝突模擬開關
  const [simulateConflict, setSimulateConflict] = useState(false);

  useEffect(() => {
    return () => {
      // 離開頁面時確保清除模擬衝突旗標
      setMockConflictSimulation(false);
    };
  }, []);

  if (!draft) {
    return (
      <EmptyState
        title="尚未選擇班次與座位"
        description="請先查詢班次並選擇欲搭乘之座位，再進入訂票確認流程。"
        action={
          <Link
            to="/"
            className="inline-flex items-center rounded-xl bg-hsr-orange px-4 py-2.5 text-sm font-semibold text-white hover:bg-hsr-orange-dark"
          >
            前往查詢班次
          </Link>
        }
      />
    );
  }

  const seatPageUrl = `/trips/${draft.tripId}/seats?origin_id=${draft.originId}&destination_id=${draft.destinationId}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || bookingResult) return;

    const trimmedName = passengerName.trim();
    if (!trimmedName) {
      setSubmitError({ message: '請填寫乘客姓名後再送出訂單。' });
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    if (USE_MOCK) {
      setMockConflictSimulation(simulateConflict);
    }

    try {
      const res = await createBooking({
        trip_id: draft.tripId,
        seat_id: draft.seat.SeatID,
        origin_id: draft.originId,
        destination_id: draft.destinationId,
        passenger_name: trimmedName,
      });
      setBookingResult(res);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setSimulateConflict(false);
      setSubmitError({
        message: apiErr?.message ?? '建立訂單失敗，請稍後再試。',
        code: apiErr?.code,
        status: apiErr?.status,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // 成功畫面（Success）
  if (bookingResult) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {bookingResult.Result || '訂票成功'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            此為期末專題模擬訂票紀錄，無須且無真實付款流程。
          </p>
        </div>

        <dl className="mt-6 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">訂單編號（BookingID）</dt>
            <dd className="font-mono font-bold text-slate-900">
              #{bookingResult.BookingID}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">車票編號（TicketID）</dt>
            <dd className="font-mono font-bold text-slate-900">
              #{bookingResult.TicketID}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">訂單狀態</dt>
            <dd className="font-semibold text-emerald-700">
              {bookingResult.BookingStatus}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">乘客姓名</dt>
            <dd className="font-semibold text-slate-900">{passengerName}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">乘車區間 / 座位</dt>
            <dd className="font-semibold text-slate-900">
              {draft.originName} → {draft.destinationName}（第{' '}
              {draft.seat.CarNumber} 車 {draft.seat.SeatNumber}）
            </dd>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-3">
            <dt className="font-medium text-slate-700">系統計價票面金額</dt>
            <dd className="text-lg font-bold text-hsr-orange">
              {formatPrice(bookingResult.Price)}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to="/bookings"
            className="inline-flex items-center gap-1.5 rounded-xl bg-hsr-orange px-5 py-2.5 text-sm font-semibold text-white hover:bg-hsr-orange-dark"
          >
            <Ticket className="h-4 w-4" />
            前往「我的訂單」查看
          </Link>
          <Link
            to="/"
            className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            繼續查詢其他班次
          </Link>
        </div>
      </div>
    );
  }

  const isSeatConflict =
    submitError?.status === 409 && submitError?.code === 'SQL_51007';
  const isUncertainNetwork =
    submitError?.status === 503 ||
    submitError?.code === 'SQL_51003' ||
    submitError?.code === 'NETWORK_ERROR';

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to={seatPageUrl}
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-hsr-orange"
        >
          <ArrowLeft className="h-4 w-4" />
          返回選位頁修改座位
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-bold text-slate-900">確認訂票資訊</h1>
        <p className="mt-1 text-sm text-slate-500">
          請核對班次、車廂與座位，填寫乘客姓名後送出建立模擬訂單。
        </p>

        {/* 行程與座位核對卡 */}
        <dl className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">乘車區間</dt>
            <dd className="mt-0.5 font-bold text-slate-900">
              {draft.originName} → {draft.destinationName}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">車次與日期</dt>
            <dd className="mt-0.5 font-mono font-bold text-slate-900">
              {draft.trainNumber && draft.serviceDate
                ? `${draft.trainNumber} · ${draft.serviceDate}`
                : [draft.trainNumber, draft.serviceDate]
                    .filter(Boolean)
                    .join(' · ') || '班次資訊未帶入，請返回選位頁重新選擇'}
            </dd>
          </div>
          {draft.departureTime && draft.arrivalTime && (
            <div>
              <dt className="text-xs text-slate-500">出發 / 抵達時間</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-800">
                {formatTime(draft.departureTime)} →{' '}
                {formatTime(draft.arrivalTime)}
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-slate-500">車廂與座位</dt>
            <dd className="mt-0.5 font-bold text-hsr-orange">
              第 {draft.seat.CarNumber} 車（{draft.seat.SeatClass}）·{' '}
              {draft.seat.SeatNumber}
            </dd>
          </div>
          <div className="sm:col-span-2 sm:border-t sm:border-slate-200 sm:pt-3">
            <dt className="text-xs text-slate-500">
              參考票價（最終票價由後端計算，前端不傳 Price）
            </dt>
            <dd className="mt-0.5 text-xl font-bold text-slate-900">
              {formatPrice(draft.estimatedPrice)}
            </dd>
          </div>
        </dl>

        {/* 錯誤提示區 */}
        {submitError && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div className="space-y-2">
                <p className="font-bold">{submitError.message}</p>
                {submitError.code && (
                  <p className="font-mono text-xs text-red-700">
                    狀態碼：{submitError.status || '網路異常'}｜代碼：
                    {submitError.code}
                  </p>
                )}

                {isSeatConflict && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(seatPageUrl, {
                        state: {
                          tripSummary: {
                            TrainNumber: draft.trainNumber ?? '',
                            ServiceDate: draft.serviceDate ?? '',
                            OriginStation: draft.originName,
                            DestinationStation: draft.destinationName,
                            DepartureTime: draft.departureTime ?? '',
                            ArrivalTime: draft.arrivalTime ?? '',
                          },
                          conflictNotice: `您剛選擇的第 ${draft.seat.CarNumber} 車 ${draft.seat.SeatNumber} 座位已被其他乘客搶先預訂（409 SQL_51007），請改選其他空位。`,
                        },
                      })
                    }
                    className="inline-flex cursor-pointer items-center rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    立即返回選位頁並刷新空位
                  </button>
                )}

                {isUncertainNetwork && (
                  <div className="pt-1">
                    <p className="text-xs text-red-700">
                      為避免重複訂票，請勿直接重送，先至「我的訂單」確認該筆交易是否已成立。
                    </p>
                    <Link
                      to="/bookings"
                      className="mt-2 inline-flex items-center rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
                    >
                      前往我的訂單確認
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 乘客資訊表單 */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="passenger-name"
              className="mb-1.5 block text-sm font-semibold text-slate-700"
            >
              乘客姓名 <span className="text-red-500">*</span>
            </label>
            <input
              id="passenger-name"
              type="text"
              required
              maxLength={50}
              value={passengerName}
              onChange={(e) => setPassengerName(e.target.value)}
              disabled={submitting}
              placeholder="請輸入乘車人姓名"
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none disabled:bg-slate-100"
            />
          </div>

          {/* 假資料模式下專屬的 409 SQL_51007 衝突測試開關 */}
          {USE_MOCK && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={simulateConflict}
                onChange={(e) => setSimulateConflict(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 h-4 w-4 accent-hsr-orange"
              />
              <span>
                <strong className="inline-flex items-center gap-1">
                  <FlaskConical className="h-3.5 w-3.5" />
                  [Mock 測試專用] 模擬他人搶先訂走此座位（觸發 409 SQL_51007）
                </strong>
                <span className="mt-0.5 block text-amber-800/90">
                  勾選後點擊送出，模擬層會將此座即時標記為已佔用並回傳 409
                  SQL_51007，方便驗證衝突提示與返回刷新選位流程。
                </span>
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                訂單送出中，請勿重複點擊...
              </>
            ) : (
              '確認送出訂票'
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
