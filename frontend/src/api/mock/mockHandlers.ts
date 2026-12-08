/**
 * 11 支 API 的高擬真模擬處理函式
 * 僅在 VITE_USE_MOCK=true 時由 src/api/hsrApi.ts 呼叫，頁面元件不得直接引用。
 */

import {
  ApiError,
  type AiCandidateTrip,
  type AiChatResponse,
  type AiChatStatus,
  type AiChatTrip,
  type AiIntent,
  type AiRecommendParams,
  type AiRecommendResponse,
  type BookingRecord,
  type CancelBookingResponse,
  type CreateBookingPayload,
  type CreateBookingResponse,
  type HealthStatus,
  type LoginPayload,
  type LoginResponse,
  type RegisterPayload,
  type RegisterResponse,
  type SeatItem,
  type SeatSearchParams,
  type ServiceDateItem,
  type Station,
  type Trip,
  type TripSearchParams,
  type TripSeatsResponse,
} from '../../types';
import { getStoredToken, notifyUnauthorized } from '../client';
import { classifyPreference, sortAiCandidates } from './mockAiEngine';
import {
  MOCK_DATES,
  MOCK_STATIONS,
  MOCK_TRIP_SCHEDULES,
  calculateMockPrices,
  diffTimeMinutes,
  getStationIdByName,
  getStationNameById,
} from './mockData';
import { mockStore } from './mockStore';

/** 模擬真實網路延遲，便於驗證 Loading 狀態與防連點機制 */
async function simulateLatency(ms = 220): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** 驗證目前模擬 token 並取得 UserID；失敗時比照真實 401 觸發登出重導 */
function requireMockAuth(): number {
  const token = getStoredToken();
  const userId = mockStore.resolveTokenUserId(token);
  if (userId === null) {
    const msg = '登入憑證無效或已過期，請重新登入';
    notifyUnauthorized(msg);
    throw new ApiError(msg, 401, 'UNAUTHORIZED');
  }
  return userId;
}

/** 1. GET /api/health */
export async function mockGetHealth(): Promise<HealthStatus> {
  await simulateLatency(140);
  return {
    DatabaseName: 'HSR_Booking_Final (Mock 模擬模式)',
    Stations: MOCK_STATIONS.length,
    Trips: MOCK_TRIP_SCHEDULES.length,
    Seats: mockStore.getTotalSeatPoolCount(),
  };
}

/** 2. GET /api/stations */
export async function mockGetStations(): Promise<Station[]> {
  await simulateLatency(150);
  return structuredClone(MOCK_STATIONS);
}

/** 3. GET /api/dates */
export async function mockGetDates(): Promise<ServiceDateItem[]> {
  await simulateLatency(150);
  return structuredClone(MOCK_DATES);
}

/** 4. GET /api/trips */
export async function mockGetTrips(params: TripSearchParams): Promise<Trip[]> {
  await simulateLatency(260);

  const { date, origin_id, destination_id } = params;
  if (!date || !origin_id || !destination_id) {
    throw new ApiError('請提供完整的乘車日期與起迄站資訊', 400, 'BAD_REQUEST');
  }
  if (origin_id === destination_id) {
    throw new ApiError('起站與迄站不可相同', 400, 'SQL_51001');
  }

  const originName = getStationNameById(origin_id);
  const destName = getStationNameById(destination_id);
  if (!originName || !destName) {
    throw new ApiError('查無指定車站編號', 400, 'SQL_51001');
  }

  const results: Trip[] = [];
  for (const schedule of MOCK_TRIP_SCHEDULES) {
    if (schedule.serviceDate !== date) continue;
    const originIdx = schedule.stops.findIndex((s) => s.stationId === origin_id);
    const destIdx = schedule.stops.findIndex(
      (s) => s.stationId === destination_id
    );
    if (originIdx === -1 || destIdx === -1 || originIdx >= destIdx) continue;

    const depStop = schedule.stops[originIdx];
    const arrStop = schedule.stops[destIdx];
    const { standardPrice, businessPrice } = calculateMockPrices(
      origin_id,
      destination_id
    );

    results.push({
      TripID: schedule.tripId,
      TrainNumber: schedule.trainNumber,
      ServiceDate: schedule.serviceDate,
      OriginStationID: origin_id,
      OriginStation: originName,
      DestinationStationID: destination_id,
      DestinationStation: destName,
      DepartureTime: `${schedule.serviceDate}T${depStop.time}`,
      ArrivalTime: `${schedule.serviceDate}T${arrStop.time}`,
      TravelMinutes: diffTimeMinutes(depStop.time, arrStop.time),
      StandardPrice: standardPrice,
      BusinessPrice: businessPrice,
    });
  }

  return results.sort((a, b) => a.DepartureTime.localeCompare(b.DepartureTime));
}

/** 5. GET /api/trips/{trip_id}/seats */
export async function mockGetTripSeats(
  tripId: number,
  params: SeatSearchParams
): Promise<TripSeatsResponse> {
  await simulateLatency(260);

  const trip = mockStore.findTripById(tripId);
  if (!trip) {
    throw new ApiError('查無此班次資料', 404, 'ROUTE_NOT_FOUND');
  }

  const originIdx = trip.stops.findIndex(
    (s) => s.stationId === params.origin_id
  );
  const destIdx = trip.stops.findIndex(
    (s) => s.stationId === params.destination_id
  );
  if (originIdx === -1 || destIdx === -1 || originIdx >= destIdx) {
    throw new ApiError('此班次未停靠指定的起迄站區間', 400, 'SQL_51002');
  }

  const rawSeats = mockStore.getSeatsForTrip(trip);
  const seats: SeatItem[] = rawSeats.map((s) => ({
    SeatID: s.SeatID,
    CarNumber: s.CarNumber,
    SeatNumber: s.SeatNumber,
    SeatClass: s.SeatClass,
    Available: mockStore.isSeatAvailable(
      trip.tripId,
      s.SeatID,
      originIdx,
      destIdx
    ),
  }));

  const { standardPrice, businessPrice } = calculateMockPrices(
    params.origin_id,
    params.destination_id
  );

  return {
    TripID: trip.tripId,
    OriginStationID: params.origin_id,
    DestinationStationID: params.destination_id,
    TotalAvailable: seats.filter((s) => s.Available).length,
    StandardPrice: standardPrice,
    BusinessPrice: businessPrice,
    Seats: seats,
  };
}

/** 6. POST /api/register */
export async function mockRegister(
  payload: RegisterPayload
): Promise<RegisterResponse> {
  await simulateLatency(280);

  const name = payload.name.trim();
  const email = payload.email.trim();
  const password = payload.password;

  if (!name || name.length > 50) {
    throw new ApiError('姓名不可為空且最長 50 字元', 400, 'BAD_REQUEST');
  }
  if (
    !email ||
    email.length > 100 ||
    !/^[\x20-\x7E]+@[\x20-\x7E]+\.[\x20-\x7E]+$/.test(email)
  ) {
    throw new ApiError(
      '請輸入有效的 ASCII 電子郵件格式（最長 100 字元）',
      400,
      'BAD_REQUEST'
    );
  }
  if (!password || password.length < 8 || password.length > 128) {
    throw new ApiError('密碼長度須介於 8 至 128 字元之間', 400, 'BAD_REQUEST');
  }

  if (mockStore.findUserByEmail(email)) {
    throw new ApiError('此電子郵件已被註冊，請改用其他信箱或直接登入', 409, 'EMAIL_EXISTS');
  }

  return mockStore.createUser(name, email, password);
}

/** 7. POST /api/login */
export async function mockLogin(payload: LoginPayload): Promise<LoginResponse> {
  await simulateLatency(260);

  const user = mockStore.verifyUserCredentials(payload.email, payload.password);
  if (!user) {
    throw new ApiError('電子郵件或密碼錯誤，請重新確認', 401, 'INVALID_LOGIN');
  }

  const { token, expiresIn } = mockStore.issueToken(user.UserID);
  return {
    token,
    expires_in: expiresIn,
    user,
  };
}

/** 8. GET /api/bookings */
export async function mockGetBookings(): Promise<BookingRecord[]> {
  await simulateLatency(240);
  const userId = requireMockAuth();
  return mockStore.getBookingsByUser(userId);
}

/** 9. POST /api/bookings */
export async function mockCreateBooking(
  payload: CreateBookingPayload
): Promise<CreateBookingResponse> {
  await simulateLatency(350);
  const userId = requireMockAuth();

  if (!payload.passenger_name || !payload.passenger_name.trim()) {
    throw new ApiError('請填寫乘客姓名', 400, 'BAD_REQUEST');
  }

  const trip = mockStore.findTripById(payload.trip_id);
  if (!trip) {
    throw new ApiError('查無指定班次', 400, 'SQL_51005');
  }

  const originIdx = trip.stops.findIndex(
    (s) => s.stationId === payload.origin_id
  );
  const destIdx = trip.stops.findIndex(
    (s) => s.stationId === payload.destination_id
  );
  if (originIdx === -1 || destIdx === -1 || originIdx >= destIdx) {
    throw new ApiError('所選起迄站區間無效', 400, 'SQL_51002');
  }

  const seat = mockStore
    .getSeatsForTrip(trip)
    .find((s) => s.SeatID === payload.seat_id);
  if (!seat) {
    throw new ApiError('所選座位編號不存在', 400, 'SQL_51005');
  }

  // 若啟用了模擬併發搶票衝突開關，立即將該座位由其他模擬乘客佔走並回傳 409 SQL_51007
  if (mockStore.getSimulateSeatConflict()) {
    mockStore.setSimulateSeatConflict(false);
    if (mockStore.isSeatAvailable(trip.tripId, seat.SeatID, originIdx, destIdx)) {
      mockStore.occupySeatByOtherUser({
        trip,
        seat,
        originId: payload.origin_id,
        destinationId: payload.destination_id,
        originStopIdx: originIdx,
        destinationStopIdx: destIdx,
      });
    }
    throw new ApiError('座位區間重疊，請選擇其他座位', 409, 'SQL_51007');
  }

  // 正常區間重疊檢查
  if (!mockStore.isSeatAvailable(trip.tripId, seat.SeatID, originIdx, destIdx)) {
    throw new ApiError('座位區間重疊，請選擇其他座位', 409, 'SQL_51007');
  }

  const created = mockStore.createBooking({
    userId,
    trip,
    seat,
    originId: payload.origin_id,
    destinationId: payload.destination_id,
    originStopIdx: originIdx,
    destinationStopIdx: destIdx,
    passengerName: payload.passenger_name,
  });

  return {
    BookingID: created.bookingId,
    TicketID: created.ticketId,
    Price: created.price,
    BookingStatus: 'Confirmed',
    Result: '訂票成功',
  };
}

/** 10. POST /api/bookings/{booking_id}/cancel */
export async function mockCancelBooking(
  bookingId: number
): Promise<CancelBookingResponse> {
  await simulateLatency(280);
  const userId = requireMockAuth();

  const result = mockStore.cancelBooking(userId, bookingId);
  if (!result.found) {
    throw new ApiError('查無此訂單或無權限操作他人訂單', 404, 'SQL_51008');
  }
  if (result.alreadyCancelled) {
    throw new ApiError('此訂單已處於取消狀態', 400, 'BAD_REQUEST');
  }

  return {
    BookingID: bookingId,
    BookingStatus: 'Cancelled',
    CancelledTickets: result.cancelledTickets,
    Result: '訂單已取消',
  };
}

/** 11. GET /api/ai/recommend */
export async function mockAiRecommend(
  params: AiRecommendParams
): Promise<AiRecommendResponse> {
  await simulateLatency(300);

  const originName = params.origin.trim();
  const destName = params.destination.trim();
  const preferenceText = params.preference.trim();

  const originId = getStationIdByName(originName);
  const destId = getStationIdByName(destName);

  if (!originId || !destId) {
    throw new ApiError(
      '請使用有效的車站中文名稱（例如：台北、台中）',
      400,
      'BAD_REQUEST'
    );
  }
  if (originId === destId) {
    throw new ApiError('起站與迄站不可相同', 400, 'BAD_REQUEST');
  }

  const classification = classifyPreference(preferenceText);
  if (!classification) {
    throw new ApiError(
      '無法辨識您的乘車偏好文字（相似度過低），請嘗試輸入如「我想最快到達」、「最早出發」、「我想晚一點出發」、「我想省錢」或「我希望有更多空位」。',
      400,
      'BAD_REQUEST'
    );
  }

  const targetDate = params.date?.trim() || MOCK_DATES[0].ServiceDate;
  const candidates: AiCandidateTrip[] = [];

  for (const schedule of MOCK_TRIP_SCHEDULES) {
    if (schedule.serviceDate !== targetDate) continue;
    const originIdx = schedule.stops.findIndex((s) => s.stationId === originId);
    const destIdx = schedule.stops.findIndex((s) => s.stationId === destId);
    if (originIdx === -1 || destIdx === -1 || originIdx >= destIdx) continue;

    // AI 只推薦尚有「標準車廂」空位的班次
    const availableStandardSeats = mockStore
      .getSeatsForTrip(schedule)
      .filter(
        (s) =>
          s.SeatClass === '標準車廂' &&
          mockStore.isSeatAvailable(schedule.tripId, s.SeatID, originIdx, destIdx)
      ).length;

    if (availableStandardSeats <= 0) continue;

    const depStop = schedule.stops[originIdx];
    const arrStop = schedule.stops[destIdx];
    const { standardPrice } = calculateMockPrices(originId, destId);

    candidates.push({
      TripID: schedule.tripId,
      TrainNumber: schedule.trainNumber,
      ServiceDate: schedule.serviceDate,
      OriginStationID: originId,
      DestinationStationID: destId,
      OriginStation: originName,
      DestinationStation: destName,
      DepartureTime: `${schedule.serviceDate}T${depStop.time}`,
      ArrivalTime: `${schedule.serviceDate}T${arrStop.time}`,
      TravelMinutes: diffTimeMinutes(depStop.time, arrStop.time),
      StandardPrice: standardPrice,
      AvailableStandardSeats: availableStandardSeats,
    });
  }

  const sorted = sortAiCandidates(candidates, classification.intent);

  return {
    Model: 'character n-gram + cosine 1-NN',
    Intent: classification.intent,
    Preference: classification.preferenceLabel,
    Similarity: classification.similarity,
    MatchedExample: classification.matchedExample,
    ServiceDate: targetDate,
    Recommendation: sorted.length > 0 ? sorted[0] : null,
    Candidates: sorted,
    Notice:
      '本推薦結果為資料庫專題模擬資料，僅篩選尚有標準車廂空位之班次；相似度僅供參考，正式送單前請至選位頁重新確認即時座位。',
  };
}

/* ------------------------------------------------------------------
 * 12. POST /api/ai/chat — LLM 自然語言助理模擬
 * 以規則式解析取代 Gemini：抽取站名、日期、偏好，再以模擬資料層「事實驗證」。
 * 可測試 recommended、clarify、no_service、help、unsupported 五種狀態。
 * 另提供錯誤模擬關鍵字（僅 Mock）：「模擬429」、「模擬503」、「模擬502」。
 * ------------------------------------------------------------------ */

const CHAT_NOTICE =
  '本系統使用模擬時刻與票價；座位須於正式訂票時重新確認。LLM 不會代為訂票。';

/** 偏好關鍵字對應（依序比對，先中者優先） */
const CHAT_INTENT_RULES: Array<{
  intent: AiIntent;
  label: string;
  keywords: string[];
}> = [
  { intent: 'fastest', label: '最快到達', keywords: ['最快', '快一點', '省時', '最短'] },
  { intent: 'latest', label: '最晚出發', keywords: ['最晚', '晚一點', '晚點', '傍晚', '晚上'] },
  { intent: 'cheapest', label: '最低票價', keywords: ['省錢', '便宜', '最低價', '預算'] },
  { intent: 'most_seats', label: '最多空位', keywords: ['空位', '座位多', '不擠', '人少'] },
  { intent: 'earliest', label: '最早出發', keywords: ['最早', '早一點', '早班', '一早', '早上'] },
];

const CHAT_UNSUPPORTED_KEYWORDS = [
  '幫我訂', '幫我買', '幫我取消', '付款', '信用卡', '天氣', '笑話', '股票', '寫程式', '密碼',
];
const CHAT_HELP_KEYWORDS = ['怎麼用', '如何使用', '使用方式', '你可以做什麼', '你會什麼', '幫助', '說明', 'help'];

function buildChatTrips(
  originId: number,
  destId: number,
  date: string
): AiChatTrip[] {
  const list: AiChatTrip[] = [];
  for (const schedule of MOCK_TRIP_SCHEDULES) {
    if (schedule.serviceDate !== date) continue;
    const oi = schedule.stops.findIndex((s) => s.stationId === originId);
    const di = schedule.stops.findIndex((s) => s.stationId === destId);
    if (oi === -1 || di === -1 || oi >= di) continue;

    const seats = mockStore
      .getSeatsForTrip(schedule)
      .filter(
        (s) =>
          s.SeatClass === '標準車廂' &&
          mockStore.isSeatAvailable(schedule.tripId, s.SeatID, oi, di)
      ).length;
    if (seats <= 0) continue;

    const dep = schedule.stops[oi];
    const arr = schedule.stops[di];
    const prices = calculateMockPrices(originId, destId);
    list.push({
      TripID: schedule.tripId,
      TrainNumber: schedule.trainNumber,
      ServiceDate: schedule.serviceDate,
      OriginStationID: originId,
      DestinationStationID: destId,
      OriginStation: getStationNameById(originId) ?? '',
      DestinationStation: getStationNameById(destId) ?? '',
      DepartureTime: `${schedule.serviceDate}T${dep.time}`,
      ArrivalTime: `${schedule.serviceDate}T${arr.time}`,
      TravelMinutes: diffTimeMinutes(dep.time, arr.time),
      StandardPrice: prices.standardPrice,
      BusinessPrice: prices.businessPrice,
      AvailableStandardSeats: seats,
    });
  }
  return list;
}

export async function mockAiChat(message: string): Promise<AiChatResponse> {
  await simulateLatency(700);

  const text = (message ?? '').trim();
  if (text.length < 1 || message.length > 300) {
    throw new ApiError('訊息長度須介於 1 至 300 字元', 400, 'BAD_REQUEST');
  }

  // 錯誤情境模擬（僅 Mock 測試用）
  if (text.includes('模擬429')) {
    throw new ApiError('Gemini 額度或速率已達上限，請稍後再試', 429, 'LLM_QUOTA');
  }
  if (text.includes('模擬503')) {
    throw new ApiError('後端尚未設定 Gemini 金鑰', 503, 'LLM_NOT_CONFIGURED');
  }
  if (text.includes('模擬502')) {
    throw new ApiError('LLM 上游服務發生錯誤', 502, 'LLM_UPSTREAM');
  }

  const base = {
    Model: 'mock-llm-simulator（假資料模擬）',
    Source: 'Mock 假資料層',
    Intent: null,
    Preference: null,
    OriginStation: null,
    DestinationStation: null,
    ServiceDate: null,
    AvailableDates: MOCK_DATES.map((d) => d.ServiceDate),
    Recommendation: null,
    Candidates: [] as AiChatTrip[],
    Notice: CHAT_NOTICE,
  };
  const reply = (
    status: AiChatStatus,
    text2: string,
    extra: Partial<AiChatResponse> = {}
  ): AiChatResponse => ({ ...base, Status: status, Reply: text2, ...extra });

  if (CHAT_HELP_KEYWORDS.some((k) => text.toLowerCase().includes(k))) {
    return reply(
      'help',
      '我可以依「起訖站、日期與偏好」推薦高鐵班次，例如：「台北到台中，我想搭最早的車」。偏好可說最快、最早、最晚、省錢或空位多；未指定日期時會採用最早模擬日期。我只提供查詢與推薦，不會代為訂票。'
    );
  }
  if (CHAT_UNSUPPORTED_KEYWORDS.some((k) => text.includes(k))) {
    return reply(
      'unsupported',
      '這個需求目前不在支援範圍：我只能查詢並推薦班次，無法代為訂票、取消、付款或回答其他主題。請改用網站的選位與訂單功能。'
    );
  }

  // 依出現順序抽取站名（先出現者視為起站）
  const found = MOCK_STATIONS.map((s) => ({
    station: s,
    pos: text.indexOf(s.StationName),
  }))
    .filter((x) => x.pos >= 0)
    .sort((a, b) => a.pos - b.pos);

  const dateMatch = text.match(/\d{4}-\d{2}-\d{2}/);
  const requestedDate = dateMatch ? dateMatch[0] : null;
  const rule = CHAT_INTENT_RULES.find((r) => r.keywords.some((k) => text.includes(k)));
  const intent: AiIntent = rule?.intent ?? 'earliest';
  const label = rule?.label ?? '最早出發';

  if (found.length === 0) {
    return reply('clarify', '我還不知道您要搭乘的車站，請告訴我起站與迄站，例如：「台北到台中」。');
  }
  if (found.length === 1) {
    return reply(
      'clarify',
      `我看到您提到「${found[0].station.StationName}」，但還缺少另一個車站。請補上完整的起站與迄站後重新送出，例如：「${found[0].station.StationName}到台中」。`,
      { OriginStation: found[0].station.StationName }
    );
  }

  const origin = found[0].station;
  const dest = found[1].station;
  const common = {
    OriginStation: origin.StationName,
    DestinationStation: dest.StationName,
    Intent: intent,
    Preference: label,
  };

  if (origin.StationID === dest.StationID) {
    return reply('clarify', '起站與迄站不可相同，請重新說明。', common);
  }

  // 未指定日期採最早模擬日期；指定日期若無資料則不自動換日
  const date = requestedDate ?? MOCK_DATES[0].ServiceDate;
  const dateNote = requestedDate ? '' : `未指定日期，採用最早模擬日期 ${date}。`;
  const trips = buildChatTrips(origin.StationID, dest.StationID, date);

  if (trips.length === 0) {
    const dates = MOCK_DATES.map((d) => d.ServiceDate).join('、');
    return reply(
      'no_service',
      `${dateNote}${date} ${origin.StationName}到${dest.StationName}目前查無班次或沒有標準車廂空位，系統不會自動換日。可查詢的模擬日期有：${dates}。`,
      { ...common, ServiceDate: date }
    );
  }

  const sorted = sortAiCandidates(trips, intent) as AiChatTrip[];
  const top = sorted[0];
  const hhmm = (iso: string) => iso.split('T')[1].slice(0, 5);
  return reply(
    'recommended',
    `${dateNote}${date} ${origin.StationName}到${dest.StationName}，依${label}推薦 ${top.TrainNumber} 車次，${hhmm(top.DepartureTime)} 出發、${hhmm(top.ArrivalTime)} 抵達，車程 ${top.TravelMinutes} 分鐘，標準票價 NT$ ${top.StandardPrice}，目前區間有 ${top.AvailableStandardSeats} 個可用標準座位。`,
    {
      ...common,
      ServiceDate: date,
      Recommendation: top,
      Candidates: sorted,
    }
  );
}
