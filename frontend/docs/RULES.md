# 高鐵線上訂票系統前端開發規範（RULES.md）

本文件為本專案所有開發回合必須嚴格遵守的最高準則，依據 [09_API_Handbook.md](./09_API_Handbook.md) 與專題要求制定。

---

## 1. 語言與溝通規範
- 所有使用者介面文案、按鈕文字、提示訊息、錯誤訊息、程式碼註解與開發回覆，**一律使用繁體中文**。
- 僅專有名詞、HTTP 狀態碼、API 路徑、程式識別字與後端回傳之固定列舉值（如 `Confirmed`、`Cancelled`、`SQL_51007`）維持原文。

## 2. 專題定位與免責聲明
- 網站頁尾（Footer）與專題說明頁（`/about`）**必須明確標示**：
  > 「資工系資料庫系統概論期末專題模擬系統，無真實金流，車次與票價皆為測試資料」
- 嚴禁將本系統宣稱為正式台灣高鐵官網、實際營運售票服務，或將 AI 推薦相似度宣稱為模型準確率。

## 3. API 合約與大小寫規範（12 支功能 API）
嚴格遵守 [09_API_Handbook.md](./09_API_Handbook.md)（11 支）與 [12_LLM_API.md](./12_LLM_API.md)（第 12 支）所定義之 API，不得自行增刪或更改欄位大小寫：

| Method | Path | 登入 | Request 參數（`snake_case`） |
|---|---|---|---|
| `GET` | `/api/health` | 否 | 無 |
| `GET` | `/api/stations` | 否 | 無 |
| `GET` | `/api/dates` | 否 | 無 |
| `GET` | `/api/trips` | 否 | `date`, `origin_id`, `destination_id` |
| `GET` | `/api/trips/{trip_id}/seats` | 否 | `origin_id`, `destination_id` |
| `POST` | `/api/register` | 否 | `name`, `email`, `password` |
| `POST` | `/api/login` | 否 | `email`, `password` |
| `GET` | `/api/bookings` | 是 | 無 |
| `POST` | `/api/bookings` | 是 | `trip_id`, `seat_id`, `origin_id`, `destination_id`, `passenger_name` |
| `POST` | `/api/bookings/{booking_id}/cancel` | 是 | 無（可傳 `{}`） |
| `GET` | `/api/ai/recommend` | 否 | `origin`, `destination`, `preference`, `date`（選填） |
| `POST` | `/api/ai/chat` | 否 | `message`（1–300 UTF-16 字元，單次獨立查詢） |

### 欄位格式與型別規定
- **Request 欄位**：一律使用 `snake_case`（如 `origin_id`、`destination_id`、`trip_id`、`seat_id`、`passenger_name`）。
- **Response 業務資料欄位**：一律使用 `PascalCase`（如 `OriginStationID`、`DestinationStationID`、`TripID`、`PassengerName`、`BookingID`、`TicketID`）。
  - 例外：依手冊第 4.7 節，`POST /api/login` 之 `data` 頂層鍵為 `token`、`expires_in`、`user`，而 `user` 內部維持 `UserID`、`UserName`、`Email`。
- **車次號碼**：`TrainNumber` 必須保留前導零字串（如 `"0613"`、`"0809"`、`"0650"`），禁止轉為數字。
- **票價與金額**：一律維持十進位字串（如 `"500.00"`、`"750.00"`），訂票時由後端 SQL Server 計算，前端不傳 `Price`。
- **乘車日期**：格式為 `YYYY-MM-DD`，**必須從 `GET /api/dates` 動態取得**，不可寫死日期或假設當日必有班次。
- **車站識別**：
  - `GET /api/ai/recommend` 傳遞**中文站名**（`origin`、`destination`，取自 `/api/stations` 之 `StationName`）。
  - 其餘所有查詢與訂票 API 傳遞**整數 `StationID`**（`origin_id`、`destination_id`）。
- **識別碼規範**：所有 ID（`StationID`、`TripID`、`SeatID`、`BookingID`、`TicketID`、`UserID`）均為正整數，不可假設 `StationID` 即車站排列順序，亦不可硬編任何 ID。

## 4. 車廂與座位配置規範
- 全列車共 **12 節車廂**，每節車廂 **10 排**（第 1 排至第 10 排）。
- **第 1–5 車與第 7–12 車（標準車廂）**：採用 **3+2 配置**，座位代號為 `A, B, C | 走道 | D, E`（每車 50 席）。
- **第 6 車（商務車廂）**：採用 **2+2 配置（無 B 座）**，座位代號為 `A, C | 走道 | D, E`（每車 40 席）。
- 僅允許選取並送出 `Available === true` 之座位，最終佔位仍以後端交易結果為準。

## 5. 登入憑證與錯誤處理規範
- 後端無 `/api/me` 端點，登入成功後前端必須同時將 `token` 與 `user` 存入 `localStorage`，並於應用初始化時還原登入狀態。
- 受保護 API 請求須於 Header 帶上 `Authorization: Bearer <token>`。
- 任一非登入 API 回傳 **HTTP 401**（如 `UNAUTHORIZED`、`SQL_51004`）時，必須**立即清除 `localStorage` 與記憶體內登入狀態，並導回登入頁（`/auth`）**提示重新登入。
- `/api/login` 本身回傳 `401 INVALID_LOGIN` 時停留在登入頁並顯示錯誤訊息，不進行重導。
- 所有錯誤提示**優先顯示後端回傳之 `json.error` 文字**，並依 `code` 執行對應處理（例如 `409 SQL_51007` 提示座位被訂走並引導／自動刷新座位圖；`409 SQL_51006` 提示班次停售；`503 SQL_51003` 提示先查詢訂單再決定是否重試）。

## 6. API 與假資料隔離規範
- 所有 API 呼叫邏輯必須集中於 `src/api/` 目錄下，並統一使用**相對路徑 `/api/...`**。
- 開發伺服器代理設定於 `vite.config.ts`，將 `/api` 轉送至 `http://127.0.0.1:5000`（`changeOrigin: true`）；**嚴禁使用 `mode: "no-cors"`** 或停用瀏覽器安全機制。
- 透過環境變數 `.env` 的 `VITE_USE_MOCK`（`"true"` / `"false"`）切換高擬真假資料層（`src/api/mock/`）與真實後端，頁面元件不得直接引用 `src/api/mock/` 內部的假資料陣列。

## 7. 防呆與安全標準
- **四狀態必備**：所有資料載入頁面均須明確實作 **Loading（載入中）、Empty（查無資料）、Error（錯誤狀態）、Success（成功呈現）** 四種畫面狀態。
- **防連點與交易安全**：訂票送出期間必須鎖定送出按鈕避免重複點擊；若遇連線中斷或 `503`，不得自動重送訂單，應提示使用者先至「我的訂單」確認結果。
- **LLM 助理安全**：`POST /api/ai/chat` 的 `Reply` 一律以純文字渲染（禁止 `dangerouslySetInnerHTML`）；前端嚴禁出現 `GEMINI_API_KEY` 或任何 `VITE_` 金鑰變數；僅 `Status === "recommended"` 且 `Recommendation` 非空才顯示班次與「前往選位」按鈕；送出中鎖定按鈕，逾時與 429/502/503 不自動重送。
- **二次確認**：取消訂單屬於不可逆狀態變更，必須顯示**二次確認彈窗（ConfirmModal）**經使用者明確確認後始得送出請求。
- **機密與個資保護**：程式碼與版本庫中**嚴禁寫死任何真實密碼、個人資料或有效 Token**；假資料層驗證課堂公開測試帳號須採雜湊比對且動態簽發模擬憑證。
  - 例外說明：API 手冊第 4.7 節公開之「課堂示範密碼」僅可作為登入頁提示文字顯示，供現場 Demo 使用；驗證邏輯仍須維持雜湊比對，不得以明文比對，亦不得用於任何真實帳號。
