/**
 * 高擬真假資料狀態儲存中心（模擬 SQL Server 資料庫與憑證驗證）
 * 支援：
 * - 會員註冊與登入驗證（使用 SHA-256 雜湊比對，不寫死明文密碼與有效 Token）
 * - 動態建立／取消訂單與歷史紀錄保留
 * - 區間座位重疊檢查（同座不重疊區間可分段售出，重疊則拒絕 409 SQL_51007）
 * - 可切換的「模擬搶票衝突 (409 SQL_51007)」測試開關
 */

import type { BookingRecord, TicketDetail, UserInfo } from '../../types';
import {
  DEMO_PASSWORD_SHA256,
  MOCK_TRIP_SCHEDULES,
  buildTrainSeats,
  calculateMockPrices,
  getStationNameById,
  type MockSeatDefinition,
  type MockTripSchedule,
} from './mockData';

/** 簡易純 TypeScript SHA-256 實作（確保所有環境皆可同步雜湊比對） */
export function sha256Hex(input: string): string {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];

  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

export interface MockUserAccount {
  UserID: number;
  UserName: string;
  Email: string;
  passwordHash: string;
}

export interface MockStoredBooking {
  userId: number;
  tripId: number;
  seatId: number;
  originStopIdx: number;
  destinationStopIdx: number;
  record: BookingRecord;
}

/** 各組列車（0, 1, 2）預先產生的座位清單 */
const TRAIN_SEAT_POOLS: Record<number, MockSeatDefinition[]> = {
  0: buildTrainSeats(0),
  1: buildTrainSeats(1),
  2: buildTrainSeats(2),
};

class MockDatabaseStore {
  private users: MockUserAccount[] = [];
  private activeTokens = new Map<string, { userId: number; expiresAt: number }>();
  private bookings: MockStoredBooking[] = [];
  private nextUserId = 3;
  private nextBookingId = 10;
  private nextTicketId = 10;
  /** 開發測試用：下一次訂票是否強制模擬他人搶先訂走（409 SQL_51007） */
  private simulateNextSeatConflict = false;

  constructor() {
    this.seedInitialData();
  }

  private seedInitialData(): void {
    this.users = [
      {
        UserID: 1,
        UserName: '示範會員',
        Email: 'test@example.com',
        passwordHash: DEMO_PASSWORD_SHA256,
      },
      {
        UserID: 2,
        UserName: '測試同學',
        Email: 'demo2@example.com',
        passwordHash: DEMO_PASSWORD_SHA256,
      },
    ];

    // 預先建立 2 筆 0613（TripID=1）已確認訂單（讓台北->台中 TotalAvailable = 590 - 2 = 588，對齊手冊範例）
    // 以及 1 筆 0809（TripID=2）已確認訂單（讓 0809 空位較多，方便演示 AI most_seats 模式）
    this.bookings = [];
    this.seedBooking({
      bookingId: 1,
      ticketId: 1,
      userId: 1,
      tripId: 1,
      seatCar: 1,
      seatNumber: '1A',
      originId: 2,
      destinationId: 7,
      passengerName: '示範會員',
      bookingDate: '2026-12-05T19:20:00',
    });
    this.seedBooking({
      bookingId: 2,
      ticketId: 2,
      userId: 2,
      tripId: 1,
      seatCar: 6,
      seatNumber: '2A',
      originId: 2,
      destinationId: 12,
      passengerName: '測試同學',
      bookingDate: '2026-12-05T20:05:00',
    });
    this.seedBooking({
      bookingId: 3,
      ticketId: 3,
      userId: 2,
      tripId: 2,
      seatCar: 1,
      seatNumber: '3C',
      originId: 2,
      destinationId: 7,
      passengerName: '測試同學',
      bookingDate: '2026-12-05T21:15:00',
    });
  }

  private seedBooking(params: {
    bookingId: number;
    ticketId: number;
    userId: number;
    tripId: number;
    seatCar: number;
    seatNumber: string;
    originId: number;
    destinationId: number;
    passengerName: string;
    bookingDate: string;
  }): void {
    const trip = this.findTripById(params.tripId);
    if (!trip) return;
    const seats = this.getSeatsForTrip(trip);
    const seat = seats.find(
      (s) => s.CarNumber === params.seatCar && s.SeatNumber === params.seatNumber
    );
    if (!seat) return;

    const originIdx = trip.stops.findIndex((s) => s.stationId === params.originId);
    const destIdx = trip.stops.findIndex((s) => s.stationId === params.destinationId);
    if (originIdx === -1 || destIdx === -1 || originIdx >= destIdx) return;

    const { standardPrice, businessPrice } = calculateMockPrices(
      params.originId,
      params.destinationId
    );
    const price = seat.SeatClass === '商務車廂' ? businessPrice : standardPrice;

    const ticket: TicketDetail = {
      BookingID: params.bookingId,
      TicketID: params.ticketId,
      PassengerName: params.passengerName,
      TrainNumber: trip.trainNumber,
      ServiceDate: trip.serviceDate,
      OriginStation: getStationNameById(params.originId) ?? '',
      DestinationStation: getStationNameById(params.destinationId) ?? '',
      DepartureTime: `${trip.serviceDate}T${trip.stops[originIdx].time}`,
      ArrivalTime: `${trip.serviceDate}T${trip.stops[destIdx].time}`,
      CarNumber: seat.CarNumber,
      SeatNumber: seat.SeatNumber,
      SeatClass: seat.SeatClass,
      Price: price,
      TicketStatus: 'Active',
    };

    this.bookings.push({
      userId: params.userId,
      tripId: trip.tripId,
      seatId: seat.SeatID,
      originStopIdx: originIdx,
      destinationStopIdx: destIdx,
      record: {
        BookingID: params.bookingId,
        BookingDate: params.bookingDate,
        BookingStatus: 'Confirmed',
        TotalTickets: 1,
        ActiveTickets: 1,
        CancelledTickets: 0,
        OriginalAmount: price,
        ConfirmedTicketAmount: price,
        Tickets: [ticket],
      },
    });
  }

  public getSimulateSeatConflict(): boolean {
    return this.simulateNextSeatConflict;
  }

  public setSimulateSeatConflict(enabled: boolean): void {
    this.simulateNextSeatConflict = enabled;
  }

  public getTotalSeatPoolCount(): number {
    return Object.values(TRAIN_SEAT_POOLS).reduce(
      (sum, list) => sum + list.length,
      0
    );
  }

  public findTripById(tripId: number): MockTripSchedule | undefined {
    return MOCK_TRIP_SCHEDULES.find((t) => t.tripId === tripId);
  }

  public getSeatsForTrip(trip: MockTripSchedule): MockSeatDefinition[] {
    return TRAIN_SEAT_POOLS[trip.trainSetIndex] ?? [];
  }

  /** 判斷某班次某座位在指定起迄停靠序區間是否仍可預約 */
  public isSeatAvailable(
    tripId: number,
    seatId: number,
    originStopIdx: number,
    destStopIdx: number
  ): boolean {
    return !this.bookings.some(
      (b) =>
        b.tripId === tripId &&
        b.seatId === seatId &&
        b.record.BookingStatus === 'Confirmed' &&
        b.originStopIdx < destStopIdx &&
        originStopIdx < b.destinationStopIdx
    );
  }

  public findUserByEmail(email: string): MockUserAccount | undefined {
    const normalized = email.trim().toLowerCase();
    return this.users.find((u) => u.Email.toLowerCase() === normalized);
  }

  public createUser(
    name: string,
    email: string,
    password: string
  ): UserInfo {
    const newUser: MockUserAccount = {
      UserID: this.nextUserId++,
      UserName: name.trim(),
      Email: email.trim(),
      passwordHash: sha256Hex(password),
    };
    this.users.push(newUser);
    return {
      UserID: newUser.UserID,
      UserName: newUser.UserName,
      Email: newUser.Email,
    };
  }

  public verifyUserCredentials(
    email: string,
    password: string
  ): UserInfo | null {
    const account = this.findUserByEmail(email);
    if (!account) return null;
    if (account.passwordHash !== sha256Hex(password)) return null;
    return {
      UserID: account.UserID,
      UserName: account.UserName,
      Email: account.Email,
    };
  }

  /** 動態產生模擬短效憑證（效期 3600 秒） */
  public issueToken(userId: number): { token: string; expiresIn: number } {
    const randomPart = Math.random().toString(36).slice(2, 12);
    const token = `mock_session_${userId}_${Date.now()}_${randomPart}`;
    const expiresIn = 3600;
    this.activeTokens.set(token, {
      userId,
      expiresAt: Date.now() + expiresIn * 1000,
    });
    return { token, expiresIn };
  }

  /**
   * 驗證模擬憑證
   * 若使用者重新整理頁面，保留解析 `mock_session_<userId>_...` 格式之相容性，
   * 同時檢查逾期或被動失效測試。
   */
  public resolveTokenUserId(token: string | null): number | null {
    if (!token) return null;
    const entry = this.activeTokens.get(token);
    if (entry) {
      if (Date.now() > entry.expiresAt) {
        this.activeTokens.delete(token);
        return null;
      }
      return entry.userId;
    }

    // 頁面重新整理後若仍持有當次建立之模擬憑證，解析對應測試使用者並檢查 1 小時效期
    const match = token.match(/^mock_session_(\d+)_(\d+)_[a-z0-9]+$/);
    if (!match) return null;
    const userId = Number(match[1]);
    const issuedAt = Number(match[2]);
    const userExists = this.users.some((u) => u.UserID === userId);
    if (!userExists || Date.now() - issuedAt > 3600 * 1000) {
      return null;
    }
    return userId;
  }

  public getBookingsByUser(userId: number): BookingRecord[] {
    return this.bookings
      .filter((b) => b.userId === userId)
      .map((b) => structuredClone(b.record))
      .sort((a, b) => {
        if (a.BookingDate !== b.BookingDate) {
          return b.BookingDate.localeCompare(a.BookingDate);
        }
        return b.BookingID - a.BookingID;
      });
  }

  public createBooking(params: {
    userId: number;
    trip: MockTripSchedule;
    seat: MockSeatDefinition;
    originId: number;
    destinationId: number;
    originStopIdx: number;
    destinationStopIdx: number;
    passengerName: string;
  }): { bookingId: number; ticketId: number; price: string } {
    const bookingId = this.nextBookingId++;
    const ticketId = this.nextTicketId++;
    const { standardPrice, businessPrice } = calculateMockPrices(
      params.originId,
      params.destinationId
    );
    const price =
      params.seat.SeatClass === '商務車廂' ? businessPrice : standardPrice;

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const bookingDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

    const ticket: TicketDetail = {
      BookingID: bookingId,
      TicketID: ticketId,
      PassengerName: params.passengerName.trim(),
      TrainNumber: params.trip.trainNumber,
      ServiceDate: params.trip.serviceDate,
      OriginStation: getStationNameById(params.originId) ?? '',
      DestinationStation: getStationNameById(params.destinationId) ?? '',
      DepartureTime: `${params.trip.serviceDate}T${params.trip.stops[params.originStopIdx].time}`,
      ArrivalTime: `${params.trip.serviceDate}T${params.trip.stops[params.destinationStopIdx].time}`,
      CarNumber: params.seat.CarNumber,
      SeatNumber: params.seat.SeatNumber,
      SeatClass: params.seat.SeatClass,
      Price: price,
      TicketStatus: 'Active',
    };

    this.bookings.push({
      userId: params.userId,
      tripId: params.trip.tripId,
      seatId: params.seat.SeatID,
      originStopIdx: params.originStopIdx,
      destinationStopIdx: params.destinationStopIdx,
      record: {
        BookingID: bookingId,
        BookingDate: bookingDate,
        BookingStatus: 'Confirmed',
        TotalTickets: 1,
        ActiveTickets: 1,
        CancelledTickets: 0,
        OriginalAmount: price,
        ConfirmedTicketAmount: price,
        Tickets: [ticket],
      },
    });

    return { bookingId, ticketId, price };
  }

  /**
   * 模擬他人搶走該座位（供 409 SQL_51007 測試模式使用）
   */
  public occupySeatByOtherUser(params: {
    trip: MockTripSchedule;
    seat: MockSeatDefinition;
    originId: number;
    destinationId: number;
    originStopIdx: number;
    destinationStopIdx: number;
  }): void {
    this.createBooking({
      userId: 2,
      trip: params.trip,
      seat: params.seat,
      originId: params.originId,
      destinationId: params.destinationId,
      originStopIdx: params.originStopIdx,
      destinationStopIdx: params.destinationStopIdx,
      passengerName: '其他模擬乘客',
    });
  }

  public cancelBooking(
    userId: number,
    bookingId: number
  ): { found: boolean; alreadyCancelled: boolean; cancelledTickets: number } {
    const target = this.bookings.find(
      (b) => b.record.BookingID === bookingId && b.userId === userId
    );
    if (!target) {
      return { found: false, alreadyCancelled: false, cancelledTickets: 0 };
    }
    if (target.record.BookingStatus === 'Cancelled') {
      return { found: true, alreadyCancelled: true, cancelledTickets: 0 };
    }

    target.record.BookingStatus = 'Cancelled';
    target.record.ActiveTickets = 0;
    target.record.CancelledTickets = target.record.TotalTickets;
    target.record.ConfirmedTicketAmount = '0.00';
    target.record.Tickets = target.record.Tickets.map((t) => ({
      ...t,
      TicketStatus: 'Cancelled',
    }));

    return {
      found: true,
      alreadyCancelled: false,
      cancelledTickets: target.record.CancelledTickets,
    };
  }
}

export const mockStore = new MockDatabaseStore();
