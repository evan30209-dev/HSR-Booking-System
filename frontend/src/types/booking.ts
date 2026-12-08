/**
 * 訂單查詢、建立與取消型別定義
 * 對齊 09_API_Handbook.md 4.8 ~ 4.10 節。
 */

import type { SeatClass } from './seat';

/** 訂單狀態 */
export type BookingStatus = 'Confirmed' | 'Cancelled';

/** 車票狀態 */
export type TicketStatus = 'Active' | 'Cancelled';

/** 單張車票明細 */
export interface TicketDetail {
  BookingID: number;
  TicketID: number;
  PassengerName: string;
  /** 保留前導零字串 */
  TrainNumber: string;
  ServiceDate: string;
  OriginStation: string;
  DestinationStation: string;
  DepartureTime: string;
  ArrivalTime: string;
  CarNumber: number;
  SeatNumber: string;
  SeatClass: SeatClass;
  /** 十進位票價字串 */
  Price: string;
  TicketStatus: TicketStatus;
}

/** GET /api/bookings 單筆訂單資料 */
export interface BookingRecord {
  BookingID: number;
  BookingDate: string;
  BookingStatus: BookingStatus;
  TotalTickets: number;
  ActiveTickets: number;
  CancelledTickets: number;
  /** 原始票面金額（十進位字串） */
  OriginalAmount: string;
  /** 仍有效之已確認票面金額（十進位字串，非實收） */
  ConfirmedTicketAmount: string;
  Tickets: TicketDetail[];
}

/** POST /api/bookings 請求內容（snake_case；前端不傳 Price） */
export interface CreateBookingPayload {
  trip_id: number;
  seat_id: number;
  origin_id: number;
  destination_id: number;
  passenger_name: string;
}

/** POST /api/bookings 成功回傳資料 */
export interface CreateBookingResponse {
  BookingID: number;
  TicketID: number;
  Price: string;
  BookingStatus: BookingStatus;
  Result: string;
}

/** POST /api/bookings/{booking_id}/cancel 成功回傳資料 */
export interface CancelBookingResponse {
  BookingID: number;
  BookingStatus: BookingStatus;
  CancelledTickets: number;
  Result: string;
}
