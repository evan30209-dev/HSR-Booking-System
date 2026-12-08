/**
 * 系統環境與共用常數設定
 * 透過 .env 的 VITE_USE_MOCK 控制假資料模擬層與真實後端切換。
 */

/** 是否啟用高擬真前端假資料模式 */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

/** 本機儲存鍵名（後端無 /api/me，登入後同時存 token 與 user） */
export const AUTH_STORAGE_KEYS = {
  TOKEN: 'hsr_booking_token',
  USER: 'hsr_booking_user',
} as const;

/**
 * 課堂公開示範帳號與密碼（僅供登入頁提示文字顯示，來源：docs/09_API_Handbook.md 第 4.7 節）。
 * 注意：此為公開測試資料，驗證邏輯仍採雜湊比對，不得用於真實帳號。
 */
export const DEMO_ACCOUNTS = [
  { email: 'test@example.com', label: '示範會員' },
  { email: 'demo2@example.com', label: '示範會員二' },
] as const;
export const DEMO_PASSWORD_HINT = 'Demo1234!';

/** 全站頁尾與專題說明頁必須標示之專題免責聲明（嚴格依 docs/RULES.md） */
export const PROJECT_DISCLAIMER =
  '資工系資料庫系統概論期末專題模擬系統，無真實金流，車次與票價皆為測試資料';
