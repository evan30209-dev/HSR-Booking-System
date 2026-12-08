/**
 * 座位查詢請求與回應型別定義
 * 對齊 09_API_Handbook.md 4.5 節與 12 節車廂座位配置規範。
 */

/** 車廂等級（後端固定中文值） */
export type SeatClass = '標準車廂' | '商務車廂';

/** GET /api/trips/{trip_id}/seats 查詢參數 */
export interface SeatSearchParams {
  origin_id: number;
  destination_id: number;
}

/** 單筆座位資料 */
export interface SeatItem {
  SeatID: number;
  /** 車廂編號：1 ~ 12（第 6 車為商務車廂，其餘為標準車廂） */
  CarNumber: number;
  /** 座位編號，例如 "1A"、"10E"（第 6 車無 B 座） */
  SeatNumber: string;
  SeatClass: SeatClass;
  Available: boolean;
}

/** GET /api/trips/{trip_id}/seats 回傳資料 */
export interface TripSeatsResponse {
  TripID: number;
  OriginStationID: number;
  DestinationStationID: number;
  TotalAvailable: number;
  StandardPrice: string;
  BusinessPrice: string;
  Seats: SeatItem[];
}
