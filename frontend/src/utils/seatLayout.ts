/**
 * 高鐵 12 節車廂與座位配置輔助工具
 * 嚴格遵守 docs/RULES.md：
 * - 共 12 節車廂、每車 10 排（1 ~ 10）
 * - 第 1–5、7–12 車為標準車廂：A, B, C | 走道 | D, E（3+2 配置，每車 50 席）
 * - 第 6 車為商務車廂：無 B 座，A, C | 走道 | D, E（2+2 配置，每車 40 席）
 */

import type { SeatClass, SeatItem } from '../types';

export const TOTAL_CARS = 12;
export const ROWS_PER_CAR = 10;
export const BUSINESS_CAR_NUMBER = 6;

export const STANDARD_LEFT_COLS = ['A', 'B', 'C'] as const;
export const STANDARD_RIGHT_COLS = ['D', 'E'] as const;

export const BUSINESS_LEFT_COLS = ['A', 'C'] as const;
export const BUSINESS_RIGHT_COLS = ['D', 'E'] as const;

/** 判斷是否為商務車廂（第 6 車） */
export function isBusinessCar(carNumber: number): boolean {
  return carNumber === BUSINESS_CAR_NUMBER;
}

/** 取得車廂等級中文名稱 */
export function getCarSeatClass(carNumber: number): SeatClass {
  return isBusinessCar(carNumber) ? '商務車廂' : '標準車廂';
}

/** 取得指定車廂的左右側欄位配置 */
export function getCarColumns(carNumber: number): {
  left: readonly string[];
  right: readonly string[];
} {
  if (isBusinessCar(carNumber)) {
    return {
      left: BUSINESS_LEFT_COLS,
      right: BUSINESS_RIGHT_COLS,
    };
  }
  return {
    left: STANDARD_LEFT_COLS,
    right: STANDARD_RIGHT_COLS,
  };
}

/** 解析座位編號（如 "10E"）為排號與欄字母 */
export function parseSeatNumber(seatNumber: string): {
  row: number;
  col: string;
} {
  const match = seatNumber.match(/^(\d+)([A-E])$/);
  if (!match) {
    return { row: 0, col: '' };
  }
  return {
    row: Number(match[1]),
    col: match[2],
  };
}

/** 計算各車廂剩餘座位數摘要 */
export function summarizeCarAvailability(seats: SeatItem[]): Array<{
  carNumber: number;
  seatClass: SeatClass;
  availableCount: number;
  totalCount: number;
}> {
  const summary: Array<{
    carNumber: number;
    seatClass: SeatClass;
    availableCount: number;
    totalCount: number;
  }> = [];

  for (let car = 1; car <= TOTAL_CARS; car += 1) {
    const carSeats = seats.filter((s) => s.CarNumber === car);
    summary.push({
      carNumber: car,
      seatClass: getCarSeatClass(car),
      availableCount: carSeats.filter((s) => s.Available).length,
      totalCount: carSeats.length,
    });
  }

  return summary;
}
