/**
 * 高鐵訂票系統 11 支核心 API 統一對外介面
 * - 依據 .env 之 VITE_USE_MOCK 自動切換「高擬真假資料層」與「真實後端 API」
 * - 真實模式一律呼叫相對路徑 /api/...（由 vite.config.ts proxy 轉送至 http://127.0.0.1:5000）
 * - Request 欄位嚴格維持 snake_case；Response 維持手冊定義格式
 */

import type {
  AiChatResponse,
  AiRecommendParams,
  AiRecommendResponse,
  BookingRecord,
  CancelBookingResponse,
  CreateBookingPayload,
  CreateBookingResponse,
  HealthStatus,
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  RegisterResponse,
  SeatSearchParams,
  ServiceDateItem,
  Station,
  Trip,
  TripSearchParams,
  TripSeatsResponse,
} from '../types';
import { apiRequest } from './client';
import { USE_MOCK } from './config';
import {
  mockAiChat,
  mockAiRecommend,
  mockCancelBooking,
  mockCreateBooking,
  mockGetBookings,
  mockGetDates,
  mockGetHealth,
  mockGetStations,
  mockGetTripSeats,
  mockGetTrips,
  mockLogin,
  mockRegister,
} from './mock/mockHandlers';
import { mockStore } from './mock/mockStore';

/** 1. GET /api/health — 系統與資料庫健康檢查 */
export async function getHealth(): Promise<HealthStatus> {
  if (USE_MOCK) return mockGetHealth();
  return apiRequest<HealthStatus>('/api/health');
}

/** 2. GET /api/stations — 取得 12 座車站列表 */
export async function getStations(): Promise<Station[]> {
  if (USE_MOCK) return mockGetStations();
  return apiRequest<Station[]>('/api/stations');
}

/** 3. GET /api/dates — 動態取得可查詢乘車日期 */
export async function getDates(): Promise<ServiceDateItem[]> {
  if (USE_MOCK) return mockGetDates();
  return apiRequest<ServiceDateItem[]>('/api/dates');
}

/** 4. GET /api/trips — 查詢符合區間之班次 */
export async function getTrips(params: TripSearchParams): Promise<Trip[]> {
  if (USE_MOCK) return mockGetTrips(params);
  const query = new URLSearchParams({
    date: params.date,
    origin_id: String(params.origin_id),
    destination_id: String(params.destination_id),
  });
  return apiRequest<Trip[]>(`/api/trips?${query.toString()}`);
}

/** 5. GET /api/trips/{trip_id}/seats — 查詢指定班次與區間座位圖 */
export async function getTripSeats(
  tripId: number,
  params: SeatSearchParams
): Promise<TripSeatsResponse> {
  if (USE_MOCK) return mockGetTripSeats(tripId, params);
  const query = new URLSearchParams({
    origin_id: String(params.origin_id),
    destination_id: String(params.destination_id),
  });
  return apiRequest<TripSeatsResponse>(
    `/api/trips/${tripId}/seats?${query.toString()}`
  );
}

/** 6. POST /api/register — 會員註冊 */
export async function registerMember(
  payload: RegisterPayload
): Promise<RegisterResponse> {
  if (USE_MOCK) return mockRegister(payload);
  return apiRequest<RegisterResponse>('/api/register', {
    method: 'POST',
    payload,
  });
}

/** 7. POST /api/login — 會員登入（帳密錯誤回 401 INVALID_LOGIN，不觸發強制重導） */
export async function loginMember(
  payload: LoginPayload
): Promise<LoginResponse> {
  if (USE_MOCK) return mockLogin(payload);
  return apiRequest<LoginResponse>('/api/login', {
    method: 'POST',
    payload,
    skipUnauthorizedRedirect: true,
  });
}

/** 8. GET /api/bookings — 查詢本人歷史與有效訂單（需登入） */
export async function getBookings(): Promise<BookingRecord[]> {
  if (USE_MOCK) return mockGetBookings();
  return apiRequest<BookingRecord[]>('/api/bookings', { auth: true });
}

/** 9. POST /api/bookings — 建立單張訂票訂單（需登入；前端不傳 Price） */
export async function createBooking(
  payload: CreateBookingPayload
): Promise<CreateBookingResponse> {
  if (USE_MOCK) return mockCreateBooking(payload);
  return apiRequest<CreateBookingResponse>('/api/bookings', {
    method: 'POST',
    payload,
    auth: true,
  });
}

/** 10. POST /api/bookings/{booking_id}/cancel — 取消本人訂單（需登入） */
export async function cancelBooking(
  bookingId: number
): Promise<CancelBookingResponse> {
  if (USE_MOCK) return mockCancelBooking(bookingId);
  return apiRequest<CancelBookingResponse>(
    `/api/bookings/${bookingId}/cancel`,
    {
      method: 'POST',
      payload: {},
      auth: true,
    }
  );
}

/** 11. GET /api/ai/recommend — AI 智慧班次推薦（傳入中文站名，非 StationID） */
export async function getAiRecommend(
  params: AiRecommendParams
): Promise<AiRecommendResponse> {
  if (USE_MOCK) return mockAiRecommend(params);
  const query = new URLSearchParams({
    origin: params.origin,
    destination: params.destination,
    preference: params.preference,
  });
  if (params.date) {
    query.set('date', params.date);
  }
  return apiRequest<AiRecommendResponse>(`/api/ai/recommend?${query.toString()}`);
}

/**
 * 12. POST /api/ai/chat — LLM 自然語言高鐵助理（第 12 階段）
 * 不需 Authorization；每次獨立解析、不保存歷史。前端不持有任何 Gemini 金鑰。
 */
export async function chatWithAi(message: string): Promise<AiChatResponse> {
  if (USE_MOCK) return mockAiChat(message);
  return apiRequest<AiChatResponse>('/api/ai/chat', {
    method: 'POST',
    payload: { message },
    // LLM 呼叫較慢，設定 30 秒逾時避免畫面無限等待
    timeoutMs: 30000,
  });
}

/**
 * 模擬測試工具（僅在 VITE_USE_MOCK=true 時有效）：
 * 切換下一次送出訂票是否模擬他人搶先訂走（409 SQL_51007）。
 */
export function setMockConflictSimulation(enabled: boolean): void {
  if (USE_MOCK) {
    mockStore.setSimulateSeatConflict(enabled);
  }
}

export function getMockConflictSimulation(): boolean {
  return USE_MOCK ? mockStore.getSimulateSeatConflict() : false;
}
