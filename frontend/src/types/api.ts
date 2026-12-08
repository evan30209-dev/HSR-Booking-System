/**
 * API 共通回應與錯誤型別定義
 * 嚴格對齊 docs/09_API_Handbook.md 第 2 節與第 5 節。
 */

/** API 成功回應封裝 */
export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
}

/** API 失敗回應封裝 */
export interface ApiErrorResponse {
  ok: false;
  error: string;
  code?: string;
}

/** API 統一回應型別 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/** 已知之後端錯誤代碼 */
export type KnownApiErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'INVALID_LOGIN'
  | 'ROUTE_NOT_FOUND'
  | 'EMAIL_EXISTS'
  | 'DATABASE_ERROR'
  | 'NO_RESULT'
  | 'HTTP_404'
  | 'SQL_51001'
  | 'SQL_51002'
  | 'SQL_51003'
  | 'SQL_51004'
  | 'SQL_51005'
  | 'SQL_51006'
  | 'SQL_51007'
  | 'SQL_51008'
  | 'NETWORK_ERROR'
  | 'CLIENT_TIMEOUT'
  | 'LLM_NOT_CONFIGURED'
  | 'LLM_CONFIG'
  | 'LLM_QUOTA'
  | 'LLM_BUSY'
  | 'LLM_NETWORK'
  | 'LLM_UPSTREAM'
  | 'LLM_BAD_RESPONSE';

/**
 * 統一 API 錯誤類別
 * 錯誤訊息優先保留後端回傳之 json.error 文字。
 */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}
