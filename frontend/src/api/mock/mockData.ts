/**
 * 高擬真假資料靜態定義
 * - 12 座台灣高鐵車站（台北 StationID=2、台中 StationID=7，與 API 手冊一致）
 * - 2 個乘車日期 × 3 組車次（0613、0809、0650）= 6 筆 Trips
 * - 每組車廂 12 節 × 10 排：1-5/7-12 車標準 3+2（50 席）、第 6 車商務 2+2 無 B 座（40 席）= 590 席
 *   3 組車型合計 1770 席，完全對應 /api/health 之 Stations: 12, Trips: 6, Seats: 1770
 */

import type { SeatClass, ServiceDateItem, Station } from '../../types';
import {
  BUSINESS_LEFT_COLS,
  BUSINESS_RIGHT_COLS,
  ROWS_PER_CAR,
  STANDARD_LEFT_COLS,
  STANDARD_RIGHT_COLS,
  TOTAL_CARS,
  isBusinessCar,
} from '../../utils/seatLayout';

/** 12 座高鐵車站 */
export const MOCK_STATIONS: Station[] = [
  { StationID: 1, StationName: '南港' },
  { StationID: 2, StationName: '台北' },
  { StationID: 3, StationName: '板橋' },
  { StationID: 4, StationName: '桃園' },
  { StationID: 5, StationName: '新竹' },
  { StationID: 6, StationName: '苗栗' },
  { StationID: 7, StationName: '台中' },
  { StationID: 8, StationName: '彰化' },
  { StationID: 9, StationName: '雲林' },
  { StationID: 10, StationName: '嘉義' },
  { StationID: 11, StationName: '台南' },
  { StationID: 12, StationName: '左營' },
];

/** 可查詢乘車日期（動態由 /api/dates 取得） */
export const MOCK_DATES: ServiceDateItem[] = [
  { ServiceDate: '2026-12-06' },
  { ServiceDate: '2026-12-07' },
];

export interface MockStopTime {
  stationId: number;
  /** HH:mm:ss */
  time: string;
}

export interface MockTripSchedule {
  tripId: number;
  trainNumber: string;
  serviceDate: string;
  /** 列車座位池群組索引（0, 1, 2），合計 3 × 590 = 1770 席 */
  trainSetIndex: number;
  /** 沿途停靠站（依行駛方向排序） */
  stops: MockStopTime[];
}

/** 0613 南下主要停靠站時刻（台北 08:17 -> 台中 09:30，車程 73 分鐘） */
const STOPS_0613: MockStopTime[] = [
  { stationId: 1, time: '08:05:00' },
  { stationId: 2, time: '08:17:00' },
  { stationId: 3, time: '08:25:00' },
  { stationId: 4, time: '08:40:00' },
  { stationId: 5, time: '08:52:00' },
  { stationId: 7, time: '09:30:00' },
  { stationId: 10, time: '09:56:00' },
  { stationId: 11, time: '10:15:00' },
  { stationId: 12, time: '10:30:00' },
];

/** 0809 南下各站皆停時刻（台北 10:47 -> 台中 12:00，車程 73 分鐘） */
const STOPS_0809: MockStopTime[] = [
  { stationId: 1, time: '10:35:00' },
  { stationId: 2, time: '10:47:00' },
  { stationId: 3, time: '10:55:00' },
  { stationId: 4, time: '11:09:00' },
  { stationId: 5, time: '11:21:00' },
  { stationId: 6, time: '11:33:00' },
  { stationId: 7, time: '12:00:00' },
  { stationId: 8, time: '12:12:00' },
  { stationId: 9, time: '12:23:00' },
  { stationId: 10, time: '12:36:00' },
  { stationId: 11, time: '12:55:00' },
  { stationId: 12, time: '13:10:00' },
];

/** 0650 北上主要停靠站時刻（台中 15:25 -> 台北 16:36，車程 71 分鐘） */
const STOPS_0650: MockStopTime[] = [
  { stationId: 12, time: '14:25:00' },
  { stationId: 11, time: '14:40:00' },
  { stationId: 10, time: '14:59:00' },
  { stationId: 7, time: '15:25:00' },
  { stationId: 5, time: '16:00:00' },
  { stationId: 4, time: '16:13:00' },
  { stationId: 3, time: '16:28:00' },
  { stationId: 2, time: '16:36:00' },
  { stationId: 1, time: '16:48:00' },
];

/** 共 6 筆模擬班次（2 日 × 3 班次） */
export const MOCK_TRIP_SCHEDULES: MockTripSchedule[] = [
  {
    tripId: 1,
    trainNumber: '0613',
    serviceDate: '2026-12-06',
    trainSetIndex: 0,
    stops: STOPS_0613,
  },
  {
    tripId: 2,
    trainNumber: '0809',
    serviceDate: '2026-12-06',
    trainSetIndex: 1,
    stops: STOPS_0809,
  },
  {
    tripId: 3,
    trainNumber: '0650',
    serviceDate: '2026-12-06',
    trainSetIndex: 2,
    stops: STOPS_0650,
  },
  {
    tripId: 4,
    trainNumber: '0613',
    serviceDate: '2026-12-07',
    trainSetIndex: 0,
    stops: STOPS_0613,
  },
  {
    tripId: 5,
    trainNumber: '0809',
    serviceDate: '2026-12-07',
    trainSetIndex: 1,
    stops: STOPS_0809,
  },
  {
    tripId: 6,
    trainNumber: '0650',
    serviceDate: '2026-12-07',
    trainSetIndex: 2,
    stops: STOPS_0650,
  },
];

export interface MockSeatDefinition {
  SeatID: number;
  CarNumber: number;
  SeatNumber: string;
  SeatClass: SeatClass;
}

/** 單列車座位總數（11 × 50 + 1 × 40 = 590） */
export const SEATS_PER_TRAIN = 590;

/**
 * 依據列車組索引產生 12 節車廂共 590 席座位定義
 * 第 6 車商務車廂無 B 座（僅 A, C, D, E），其餘車廂為標準車廂（A, B, C, D, E）。
 */
export function buildTrainSeats(trainSetIndex: number): MockSeatDefinition[] {
  const seats: MockSeatDefinition[] = [];
  let seatIdCounter = trainSetIndex * SEATS_PER_TRAIN + 1;

  for (let car = 1; car <= TOTAL_CARS; car += 1) {
    const business = isBusinessCar(car);
    const cols = business
      ? [...BUSINESS_LEFT_COLS, ...BUSINESS_RIGHT_COLS]
      : [...STANDARD_LEFT_COLS, ...STANDARD_RIGHT_COLS];
    const seatClass: SeatClass = business ? '商務車廂' : '標準車廂';

    for (let row = 1; row <= ROWS_PER_CAR; row += 1) {
      for (const col of cols) {
        seats.push({
          SeatID: seatIdCounter,
          CarNumber: car,
          SeatNumber: `${row}${col}`,
          SeatClass: seatClass,
        });
        seatIdCounter += 1;
      }
    }
  }

  return seats;
}

/**
 * 計算起迄站模擬票價（維持十進位字串，例如 "500.00"）
 * 台北(2) ↔ 台中(7) 固定為標準 "500.00" / 商務 "750.00"，完全對齊 API 手冊範例。
 */
export function calculateMockPrices(
  originId: number,
  destinationId: number
): { standardPrice: string; businessPrice: string } {
  const span = Math.abs(destinationId - originId);
  const standardNum = Math.max(100, span * 100);
  const businessNum = Math.round(standardNum * 1.5);
  return {
    standardPrice: standardNum.toFixed(2),
    businessPrice: businessNum.toFixed(2),
  };
}

/** 計算兩個 HH:mm:ss 時間點相隔分鐘數 */
export function diffTimeMinutes(startTime: string, endTime: string): number {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

/** 依 StationID 取得中文站名 */
export function getStationNameById(stationId: number): string | undefined {
  return MOCK_STATIONS.find((s) => s.StationID === stationId)?.StationName;
}

/** 依中文站名取得 StationID */
export function getStationIdByName(stationName: string): number | undefined {
  return MOCK_STATIONS.find((s) => s.StationName === stationName)?.StationID;
}

/**
 * 課堂測試帳號預設密碼之 SHA-256 雜湊值（不於程式碼寫死明文密碼）
 * 對應 docs/09_API_Handbook.md 第 4.7 節所列公開測試密碼。
 */
export const DEMO_PASSWORD_SHA256 =
  '7dbb7f051b44d7d54584a7bc6c32f00da5a3b5e6973485b9fb176fe56346b3e3';
