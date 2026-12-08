/**
 * 班次查詢請求與回應型別定義
 * Request 使用 snake_case；Response 使用 PascalCase（對齊 09_API_Handbook.md 4.4 節）。
 */

/** GET /api/trips 查詢參數 */
export interface TripSearchParams {
  /** YYYY-MM-DD，須由 /api/dates 動態取得 */
  date: string;
  /** 起站 StationID（正整數） */
  origin_id: number;
  /** 迄站 StationID（正整數） */
  destination_id: number;
}

/** GET /api/trips 單筆班次資料 */
export interface Trip {
  TripID: number;
  /** 保留前導零字串，例如 "0613" */
  TrainNumber: string;
  /** YYYY-MM-DD */
  ServiceDate: string;
  OriginStationID: number;
  OriginStation: string;
  DestinationStationID: number;
  DestinationStation: string;
  /** ISO 日期時間字串（無時區後綴，模擬台灣本地時間） */
  DepartureTime: string;
  /** ISO 日期時間字串（無時區後綴，模擬台灣本地時間） */
  ArrivalTime: string;
  TravelMinutes: number;
  /** 標準車廂票價（十進位字串，例如 "500.00"） */
  StandardPrice: string;
  /** 商務車廂票價（十進位字串，例如 "750.00"） */
  BusinessPrice: string;
}
