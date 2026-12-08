/**
 * 會員註冊與登入型別定義
 * 對齊 09_API_Handbook.md 4.6 ~ 4.7 節。
 */

/** 會員基本資訊（Response 維持 PascalCase） */
export interface UserInfo {
  UserID: number;
  UserName: string;
  Email: string;
}

/** POST /api/register 請求內容（snake_case） */
export interface RegisterPayload {
  /** 最長 50 字元 */
  name: string;
  /** 最長 100 字元 ASCII 電子郵件 */
  email: string;
  /** 8–128 字元 */
  password: string;
}

/** POST /api/register 回傳資料（不回傳密碼與 token） */
export interface RegisterResponse {
  UserID: number;
  UserName: string;
  Email: string;
}

/** POST /api/login 請求內容 */
export interface LoginPayload {
  email: string;
  password: string;
}

/**
 * POST /api/login 回傳資料
 * 依手冊第 4.7 節：頂層為 token、expires_in、user；user 內部為 PascalCase。
 */
export interface LoginResponse {
  token: string;
  expires_in: number;
  user: UserInfo;
}
