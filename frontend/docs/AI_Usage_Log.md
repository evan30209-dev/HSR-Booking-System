# AI 協作開發紀錄（AI_Usage_Log.md）

本文件記錄「高鐵線上訂票系統」前端開發過程中，使用 AI 輔助設計、實作與驗證之歷程，確保每回合均符合 [RULES.md](./RULES.md) 與 [09_API_Handbook.md](./09_API_Handbook.md)。

---

## 紀錄總覽

| 回合 | 日期 | 開發階段 | 主要任務 | RULES.md 檢核 |
|---|---|---|---|---|
| Round 1 | 2026-12-06 | 專案初始化與架構骨架 | 建立規範文件、Vite/React/TS/Tailwind 專案、完整型別、11 支 API 層與高擬真假資料層、7 大頁面路由骨架 | 通過 |
| Round 2 | 2026-12-06 | 版本控制與啟動預覽 | 補齊 `.gitignore`（排除 `node_modules` 與 `.env`）、執行 `git init` 與首次 commit、啟動本機開發伺服器 | 通過 |
| Round 3 | 2026-12-06 | UX 細節優化與專題說明頁 | 登入頁示範密碼與一鍵帶入信箱、互換自動重查、錯誤徽章顯示 HTTP 狀態碼、訂票確認頁顯示實際車次日期、/about 新增 3 區塊、手機版 RWD 修正 | 通過 |
| Round 4 | 2026-12-06 | 第 12 階段 LLM 助理整合 | 新增 POST /api/ai/chat 型別與 `chatWithAi`、Mock 五種狀態模擬、/ai-recommend 雙頁籤、/about 更新為 12 支 API | 通過 |

---

## 詳細開發日誌

### Round 1（2026-12-06）— 專案初始化、規範建立與核心骨架建置

- **需求與目標**：
  1. 完整研讀 `docs/09_API_Handbook.md`，建立 `docs/RULES.md` 與 `docs/AI_Usage_Log.md`。
  2. 規劃並建置 React + TypeScript + Vite + Tailwind CSS 專案結構。
  3. 實作嚴格對應後端合約的 TypeScript 型別、`src/api/` 呼叫層（相對路徑 `/api/...` + Vite proxy + `VITE_USE_MOCK` 切換）與高擬真假資料層（12 站、0613/0809/0650 班次、12 節車廂與第 6 車無 B 座、409 `SQL_51007` 衝突模擬、AI n-gram 餘弦相似度推薦模擬）。
  4. 建立 6 大功能頁面與專題說明頁（`/about`）之路由骨架與共用防呆元件。
- **AI 輔助產出**：
  - 產出實作計畫並經人工審核確認。
  - 建立 `docs/RULES.md`、`docs/AI_Usage_Log.md`、專案設定檔、型別、API 與假資料模擬層、共用元件與 7 大頁面骨架。
- **人工檢核與驗證結果**：
  - `npm run typecheck`（`tsc --noEmit`）：通過，0 錯誤。
  - `npm run build`（`tsc -b && vite build`）：通過，1673 個模組轉換完成（耗時 7.31s）。
  - 環境相容性紀錄：因本機 Windows 應用程式控制原則攔截未簽署原生 `.node` 檔案，已於 `package.json` 採用官方純 WebAssembly 版 `@rollup/wasm-node` 與純 JS 版 Tailwind CSS v3.4，確保本機開發與打包皆可穩定執行。
  - `RULES.md` 七大規範檢核：全數符合（繁體中文、頁尾與 `/about` 專題免責聲明、11 支 API 與大小寫、12 節車廂與第 6 車無 B 座、無 `/api/me` 之 `localStorage` 與全域 401 攔截、`/api/...` + Vite proxy + `VITE_USE_MOCK` 隔離、四狀態與二次確認彈窗、不寫死真實密碼與有效 Token）。

### Round 2（2026-12-06）— 版本控制初始化與本機預覽啟動

- **需求與目標**：
  1. 確認 `.gitignore` 確實排除 `node_modules` 與 `.env`（保留 `.env.example`）。
  2. 初始化 Git 儲存庫並建立首次提交（`feat: init project skeleton and mock api`）。
  3. 啟動 Vite 本機開發伺服器（`http://localhost:5173`）供 Chrome 檢視網站骨架。
- **AI 輔助產出**：
  - 更新 `.gitignore` 明確排除 `.env` 與 `.env.*.local`。
  - 執行 `git init`、檢查 `git status` 確認未追蹤機密與相依目錄，完成第一次 commit。
  - 啟動 Vite 開發伺服器。
- **人工檢核與驗證結果**：
  - 已確認 `node_modules/`、`dist/` 與 `.env` 均未納入版本控制。

### Round 3（2026-12-06）— UX 細節優化與專題說明頁補齊

- **使用模型**：Claude Sonnet 5.5 Medium
- **需求與目標**：針對實測 5 個細節優化，保留既有 API 串接、Mock 引擎與路由。
- **AI 輔助產出**：
  1. `/auth`：課堂測試帳號卡片顯示公開示範密碼，兩個測試帳號各加「一鍵帶入信箱」按鈕（驗證仍為雜湊比對；已於 `RULES.md` 補充例外說明）。
  2. `/`：互換起迄站後自動以新方向重新查詢；台中 → 台北可查出北上 `0650`。
  3. `/ai-recommend`：`ErrorState` 新增 `status`，徽章顯示「HTTP 400 · BAD_REQUEST」。
  4. `/booking/confirm`：車次與日期顯示「0613 · 2026-12-06」；選位頁在未帶入班次資料時由 `/api/dates` + `/api/trips` 反查，衝突導回時亦保留班次摘要。
  5. `/about`：新增「系統架構與資料庫亮點」「專題簡報與文件專區」（7 張待掛載卡片，預留連結）「團隊成員與分工」。
  6. RWD 修正：`/about` API 表格設最小寬度並橫向捲動、`/bookings` 取消按鈕不折行、選位頁標題與「走道」標示不折行。
- **人工檢核與驗證結果**：
  - `npx tsc --noEmit`、`npm run build`：通過，0 錯誤。
  - Chrome（localhost:5173）驗證 5 點皆通過；375px 手機版檢查發現的上述破版處已修正。
  - 團隊成員姓名與各交付物連結仍為預留，待使用者填寫。

### Round 4（2026-12-06）— 第 12 階段 LLM 自然語言助理整合

- **使用模型**：Claude Sonnet 5.5 Medium（功能開發）、Gemini 4 Carbon Medium（收尾驗證）
- **需求與目標**：依 `docs/12_LLM_API.md` 擴充 `POST /api/ai/chat`，保留既有 11 支 API、Mock 引擎與路由。
- **AI 輔助產出**：
  1. 型別：`AiChatRequest`、`AiChatStatus`、`AiChatTrip`、`AiChatResponse`；錯誤碼補上 `LLM_*` 與 `CLIENT_TIMEOUT`。
  2. API 層：`chatWithAi(message)`（相對路徑、無 Authorization、30 秒逾時）；`apiRequest` 新增可選 `timeoutMs`，不影響既有呼叫。
  3. Mock：`mockAiChat` 規則式解析，涵蓋 recommended、clarify、no_service、help、unsupported，並提供「模擬429／503／502」錯誤測試關鍵字。
  4. `/ai-recommend` 改為雙頁籤：原 1-NN 面板移至 `components/ai/QuickRecommendPanel.tsx`，新增 `LlmChatPanel.tsx`（300 字限制、防連點、純文字渲染 Reply、僅 recommended 顯示選位按鈕、錯誤顯示 HTTP 狀態碼與 code）。
  5. `/about`：API 表更新為 12 支、新增第 12 階段亮點卡片、團隊成員姓名改為預留文字。
  6. `RULES.md`：第 3 節更新為 12 支 API，並新增 LLM 助理安全規範。
- **人工檢核與驗證結果**：
  - `npx tsc --noEmit`、`npm run build`：通過，0 錯誤。
  - 原始碼掃描：無 `GEMINI_API_KEY`、無 `VITE_` 金鑰變數、無 `dangerouslySetInnerHTML` 實際使用。
  - Chrome 驗證：五種狀態、三種錯誤徽章、Loading 禁用按鈕、300 字計數、帶入選位、原 1-NN 功能與 `/about` 皆通過；375px 無橫向捲軸。
  - 尚未以真實後端（`VITE_USE_MOCK=false` + `llm_app.py` + Gemini 金鑰）實測，待組員電腦完成。
  - 順手修正：`vite.config.ts` 排除監看 `docs/`，避免文件被鎖定時開發伺服器中止。
