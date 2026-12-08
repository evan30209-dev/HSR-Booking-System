/**
 * AI 智慧班次推薦請求與回應型別定義
 * 對齊 09_API_Handbook.md 4.11 節。
 * 注意：此 API 傳入中文站名（origin、destination），非 StationID。
 */

/** AI 分類意圖標籤 */
export type AiIntent =
  | 'fastest'
  | 'earliest'
  | 'latest'
  | 'cheapest'
  | 'most_seats';

/** GET /api/ai/recommend 查詢參數（中文站名） */
export interface AiRecommendParams {
  /** 起站中文站名，例如 "台北" */
  origin: string;
  /** 迄站中文站名，例如 "台中" */
  destination: string;
  /** 中文乘車偏好描述 */
  preference: string;
  /** 選填 YYYY-MM-DD；省略時由後端選取最早測試日期 */
  date?: string;
}

/** AI 候選班次項目（只含尚有標準車廂空位之班次） */
export interface AiCandidateTrip {
  TripID: number;
  TrainNumber: string;
  ServiceDate: string;
  OriginStationID: number;
  DestinationStationID: number;
  OriginStation: string;
  DestinationStation: string;
  DepartureTime: string;
  ArrivalTime: string;
  TravelMinutes: number;
  StandardPrice: string;
  AvailableStandardSeats: number;
}

/** GET /api/ai/recommend 回傳資料 */
export interface AiRecommendResponse {
  Model: string;
  Intent: AiIntent;
  Preference: string;
  /** 相似度分數（非模型準確率或成功機率） */
  Similarity: number;
  MatchedExample: string;
  ServiceDate: string;
  Recommendation: AiCandidateTrip | null;
  Candidates: AiCandidateTrip[];
  Notice: string;
}

/* ------------------------------------------------------------------
 * 第 12 階段：POST /api/ai/chat（LLM 自然語言高鐵助理）
 * 對齊 docs/12_LLM_API.md。每次獨立解析、不保存聊天歷史、不需 Authorization。
 * ------------------------------------------------------------------ */

/** POST /api/ai/chat 請求內容（message 為 1–300 UTF-16 字元） */
export interface AiChatRequest {
  message: string;
}

/** HTTP 200 時的回覆狀態 */
export type AiChatStatus =
  | 'recommended'
  | 'clarify'
  | 'no_service'
  | 'help'
  | 'unsupported';

/** LLM 助理推薦班次（比 1-NN 候選多出商務車廂票價） */
export interface AiChatTrip extends AiCandidateTrip {
  BusinessPrice: string;
}

/** POST /api/ai/chat 回傳資料（除 recommended 外，Recommendation 為 null、Candidates 為空陣列） */
export interface AiChatResponse {
  Model: string;
  Source: string;
  Status: AiChatStatus;
  Intent: AiIntent | null;
  Preference: string | null;
  OriginStation: string | null;
  DestinationStation: string | null;
  ServiceDate: string | null;
  AvailableDates: string[];
  Recommendation: AiChatTrip | null;
  Candidates: AiChatTrip[];
  /** 純文字回覆，禁止以 HTML 方式渲染 */
  Reply: string;
  Notice: string;
}
