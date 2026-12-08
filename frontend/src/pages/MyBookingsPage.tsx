/**
 * 頁面 5：我的訂單頁（/bookings，受 ProtectedRoute 保護）
 * 串接：GET /api/bookings、POST /api/bookings/{booking_id}/cancel
 * 規範：
 * - 使用 token 識別會員，前端不傳 UserID
 * - 具備 Loading、Empty、Error、Success 四種狀態
 * - 取消訂單必須經過二次確認彈窗（ConfirmModal），取消成功後重新查詢訂單並保留歷史紀錄
 */

import {
  Ban,
  CalendarClock,
  CheckCircle2,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cancelBooking, getBookings } from '../api';
import { ConfirmModal } from '../components/common/ConfirmModal';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/common/StatusViews';
import { ApiError, type BookingRecord } from '../types';
import { formatDateTime, formatPrice, formatTime } from '../utils/format';

export function MyBookingsPage() {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(
    null
  );

  // 二次確認彈窗與取消中狀態
  const [targetCancel, setTargetCancel] = useState<BookingRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getBookings();
      setBookings(data);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? '載入個人訂單時發生錯誤',
        code: apiErr?.code,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleConfirmCancel = async () => {
    if (!targetCancel || cancelling) return;
    setCancelling(true);
    setActionBanner(null);
    try {
      const res = await cancelBooking(targetCancel.BookingID);
      setActionBanner({
        type: 'success',
        message: `訂單 #${res.BookingID} ${res.Result}（已釋放 ${res.CancelledTickets} 張車票座位）。`,
      });
      setTargetCancel(null);
      await loadBookings();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setActionBanner({
        type: 'error',
        message: apiErr?.message ?? '取消訂單失敗，請稍後再試。',
      });
      setTargetCancel(null);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">我的訂單</h1>
          <p className="mt-1 text-sm text-slate-500">
            檢視本人有效與歷史模擬訂單（依建立時間由新到舊排列），取消後將保留歷史紀錄並立即釋放座位。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBookings()}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          重新整理
        </button>
      </div>

      {/* 操作回饋橫幅 */}
      {actionBanner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            actionBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {actionBanner.message}
        </div>
      )}

      {/* 四種狀態 */}
      {loading ? (
        <LoadingState message="正在查詢您的個人訂單紀錄..." />
      ) : error ? (
        <ErrorState
          title="無法載入訂單"
          message={error.message}
          code={error.code}
          onRetry={() => void loadBookings()}
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          title="目前尚無任何訂票紀錄"
          description="前往班次查詢或 AI 智慧推薦選擇您想搭乘的班次並完成模擬訂票。"
          action={
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-hsr-orange px-4 py-2.5 text-sm font-semibold text-white hover:bg-hsr-orange-dark"
            >
              立即查詢班次
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const isConfirmed = booking.BookingStatus === 'Confirmed';
            return (
              <article
                key={booking.BookingID}
                className={`rounded-2xl border bg-white p-5 shadow-xs ${
                  isConfirmed ? 'border-slate-200' : 'border-slate-200/80 opacity-80'
                }`}
              >
                {/* 訂單標頭 */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-base font-bold text-slate-900">
                      訂單 #{booking.BookingID}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isConfirmed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isConfirmed ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Ban className="h-3.5 w-3.5" />
                      )}
                      {isConfirmed ? '已確認（Confirmed）' : '已取消（Cancelled）'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <CalendarClock className="h-3.5 w-3.5" />
                      建立時間：{formatDateTime(booking.BookingDate)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <div className="text-xs sm:text-right">
                      <div className="text-slate-500">
                        原始票面：{formatPrice(booking.OriginalAmount)}（有效{' '}
                        {booking.ActiveTickets} / 取消 {booking.CancelledTickets}）
                      </div>
                      <div className="font-bold text-slate-900">
                        有效確認票面金額：
                        {formatPrice(booking.ConfirmedTicketAmount)}
                      </div>
                    </div>

                    {isConfirmed && (
                      <button
                        type="button"
                        onClick={() => setTargetCancel(booking)}
                        className="cursor-pointer whitespace-nowrap rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                      >
                        取消訂單
                      </button>
                    )}
                  </div>
                </div>

                {/* 車票明細（Tickets） */}
                <div className="mt-4 space-y-2.5">
                  {booking.Tickets.map((ticket) => (
                    <div
                      key={ticket.TicketID}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
                          <Ticket className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                            <span className="font-mono">
                              {ticket.TrainNumber} 車次
                            </span>
                            <span>
                              {ticket.OriginStation} → {ticket.DestinationStation}
                            </span>
                            <span className="text-xs font-normal text-slate-500">
                              （車票 #{ticket.TicketID}）
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-600">
                            {ticket.ServiceDate} ·{' '}
                            {formatTime(ticket.DepartureTime)} -{' '}
                            {formatTime(ticket.ArrivalTime)}｜乘客：
                            <span className="font-semibold">
                              {ticket.PassengerName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                        <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-800 ring-1 ring-slate-200">
                          第 {ticket.CarNumber} 車 {ticket.SeatNumber}（
                          {ticket.SeatClass}）
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatPrice(ticket.Price)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            ticket.TicketStatus === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {ticket.TicketStatus === 'Active' ? '有效' : '已取消'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 取消訂單二次確認彈窗 */}
      <ConfirmModal
        open={Boolean(targetCancel)}
        title="確認要取消此筆訂單嗎？"
        description={
          targetCancel && (
            <div className="space-y-2">
              <p>
                您即將取消 <strong>訂單 #{targetCancel.BookingID}</strong>
                （原始票面金額 {formatPrice(targetCancel.OriginalAmount)}）。
              </p>
              <p className="text-xs text-slate-500">
                取消後系統會保留此筆歷史紀錄，並立即釋放對應車廂與區間之座位供其他乘客預訂；此操作無法復原。
              </p>
            </div>
          )
        }
        confirmText="確認取消訂單"
        cancelText="先保留訂單"
        isSubmitting={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setTargetCancel(null)}
      />
    </div>
  );
}
