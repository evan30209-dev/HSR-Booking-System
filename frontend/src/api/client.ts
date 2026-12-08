/**
 * 統一 HTTP API 請求封裝層
 * - 僅呼叫相對路徑 /api/...，開發環境由 vite.config.ts proxy 轉送至 http://127.0.0.1:5000
 * - 嚴禁使用 mode: "no-cors"
 * - 錯誤提示優先採用後端回傳之 json.error
 * - 任一受保護 API 回傳 401 時，立即觸發全域登出與導回登入頁
 */

import { ApiError, type ApiResponse } from '../types';
import { AUTH_STORAGE_KEYS } from './config';

type UnauthorizedHandler = (reasonMessage?: string) => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/** 由 AuthContext 註冊全域 401 攔截處理函式 */
export function registerUnauthorizedHandler(
  handler: UnauthorizedHandler | null
): void {
  unauthorizedHandler = handler;
}

/** 主動觸發全域 401 處理（亦供假資料模擬層共用，確保行為一致） */
export function notifyUnauthorized(reasonMessage?: string): void {
  localStorage.removeItem(AUTH_STORAGE_KEYS.TOKEN);
  localStorage.removeItem(AUTH_STORAGE_KEYS.USER);
  if (unauthorizedHandler) {
    unauthorizedHandler(reasonMessage);
  }
}

/** 取得目前儲存在 localStorage 的憑證 */
export function getStoredToken(): string | null {
  return localStorage.getItem(AUTH_STORAGE_KEYS.TOKEN);
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST';
  payload?: unknown;
  /** 是否需要登入憑證（附加 Authorization: Bearer <token>） */
  auth?: boolean;
  /** 是否忽略 401 全域登出導轉（僅 /api/login 本身帳密錯誤時設為 true） */
  skipUnauthorizedRedirect?: boolean;
  /** 逾時毫秒數；未指定則不設逾時（LLM 呼叫使用） */
  timeoutMs?: number;
}

/**
 * 發送 API 請求至相對路徑 /api/...
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    payload,
    auth = false,
    skipUnauthorizedRedirect = false,
    timeoutMs,
  } = options;

  if (!path.startsWith('/api/')) {
    throw new ApiError('API 路徑必須為相對路徑 /api/...', 400, 'BAD_REQUEST');
  }

  const headers: Record<string, string> = {};

  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getStoredToken();
    if (!token) {
      const msg = '尚未登入或登入已逾時，請重新登入後再操作';
      if (!skipUnauthorizedRedirect) {
        notifyUnauthorized(msg);
      }
      throw new ApiError(msg, 401, 'UNAUTHORIZED');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    response = await fetch(path, {
      method,
      headers,
      ...(controller ? { signal: controller.signal } : {}),
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
  } catch {
    if (controller?.signal.aborted) {
      throw new ApiError(
        `請求逾時（超過 ${Math.round((timeoutMs ?? 0) / 1000)} 秒未回應），請稍後再試。`,
        0,
        'CLIENT_TIMEOUT'
      );
    }
    throw new ApiError(
      '無法連線至伺服器，請檢查後端是否已啟動；若剛送出訂票，請先至「我的訂單」確認結果，勿重複下單。',
      0,
      'NETWORK_ERROR'
    );
  }

  if (timer) clearTimeout(timer);

  let json: ApiResponse<T> | null = null;
  try {
    json = (await response.json()) as ApiResponse<T>;
  } catch {
    json = null;
  }

  if (!response.ok || !json || !json.ok) {
    const errorMessage =
      json && !json.ok && json.error
        ? json.error
        : `請求失敗（HTTP ${response.status}）`;
    const errorCode = json && !json.ok ? json.code : undefined;

    if (response.status === 401 && !skipUnauthorizedRedirect) {
      notifyUnauthorized(errorMessage);
    }

    throw new ApiError(errorMessage, response.status, errorCode);
  }

  return json.data;
}
