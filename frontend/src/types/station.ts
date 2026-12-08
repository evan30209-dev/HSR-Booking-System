/**
 * 系統健康檢查、車站與可查詢日期型別定義
 * Response 欄位維持 PascalCase（對齊 09_API_Handbook.md 4.1 ~ 4.3 節）。
 */

/** GET /api/health 回傳資料 */
export interface HealthStatus {
  DatabaseName: string;
  Stations: number;
  Trips: number;
  Seats: number;
}

/** GET /api/stations 單筆車站資料 */
export interface Station {
  StationID: number;
  StationName: string;
}

/** GET /api/dates 單筆可查詢日期資料 */
export interface ServiceDateItem {
  /** YYYY-MM-DD 格式 */
  ServiceDate: string;
}
