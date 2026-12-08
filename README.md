# 高鐵線上訂票模擬系統（HSR Online Ticket Booking System）

> **專題免責聲明**：本專案為「資工系資料庫系統概論期末專題模擬系統，無真實金流，車次與票價皆為測試資料」，僅供課程學習與資料庫設計實作展示使用，並非台灣高鐵官方網站或實際營運售票服務。

---

## 一、三層式系統架構（Client-Server Three-Tier Architecture）

本系統全程於本機閉環環境運行（不使用 `ngrok` 或外部穿透服務）：

```text
[ Frontend 展示層 ] React 19 + TypeScript + Tailwind CSS + Vite (http://localhost:5173)
        │  所有 API 呼叫相對路徑 /api/...（經由 Vite Dev Server Proxy 同源轉發）
        ▼
[ Backend 應用層 ]  Python 3.14 + Flask RESTful API (http://127.0.0.1:5000)
        │  12 支 RESTful API（含離線字元 n-gram 1-NN 與第 12 階段 Gemini LLM 結構化解析）
        │  pyodbc + ODBC Driver 18 for SQL Server（Windows 驗證、全參數化查詢）
        ▼
[ Database 資料層 ] Microsoft SQL Server Express (localhost\SQLEXPRESS — HSR_Booking_Final)
           9 張正規化資料表、6 個 Views、3 個 Stored Procedures（sp_getapplock 防搶位鎖）、
           1 個稽核 Trigger（trg_Bookings_Audit）與 6 個非叢集索引（含 10 萬筆效能實測）
```

---

## 二、專案資料夾結構說明（對齊 Frontend / Backend / Database / Documentation）

| 資料夾 | 說明 |
|---|---|
| [`frontend/`](./frontend) | React + TypeScript + Vite + Tailwind CSS 前端專案，包含 7 大頁面、12 節車廂選位（第 6 車商務無 B 座）、12 支 API 串接與高擬真 Mock 模擬層。 |
| [`backend/`](./backend) | Python Flask 後端伺服器與自動化測試程式（`app.py`、`ai_app.py`、`llm_app.py`、`db.py`、`test_api.py`、`test_llm_api.py` 及原始階段 SQL 腳本）。 |
| [`Database/`](./Database) | 集中彙整之全部 **9 支 SQL Server 腳本**（`01_CreateDatabase.sql` ～ `11_BookingAudit.sql`），涵蓋建表、種子資料、進階查詢、預存程序、檢視表、非叢集覆蓋索引與稽核觸發程序。 |
| [`Documentation/`](./Documentation) | 專題文件專區，收錄系統與資料庫規格書、AI 使用揭露報告初稿，並預留期末最終版 ER Diagram、ODF 書面報告、簡報與海報檔案位置。 |

---

## 三、本機啟動步驟（Windows 環境）

### 事前準備
- Microsoft SQL Server Express（預設執行個體 `localhost\SQLEXPRESS`）與 SSMS
- Microsoft ODBC Driver 18 for SQL Server
- Python 3.14（或 3.12+）與 Node.js 20+

### 步驟 1：初始化 SQL Server 資料庫
於 SSMS 連線至 `localhost\SQLEXPRESS`（Windows 驗證），依序開啟並執行 `Database/` 內下列腳本：
1. `01_CreateDatabase.sql`（建立 `HSR_Booking_Final` 與核心 8 表）
2. `02_InsertData.sql`（寫入 12 站、6 班次、1,770 席與種子測試資料）
3. `04_BookingSystem.sql`（建立 3 個訂票／衝突檢查／取消預存程序）
4. `05_Views.sql`（建立 6 個檢視表）
5. `06_Indexes.sql`（建立 3 個非叢集覆蓋索引與 10 萬筆效能測試）
6. `10_SQL_Requirements.sql`（補齊 `ALTER TABLE` 約束與進階查詢驗證）
7. `11_BookingAudit.sql`（建立第 9 張表 `BookingAuditLog` 與 `trg_Bookings_Audit` Trigger）

### 步驟 2：啟動後端 Flask API（第一個 CMD 視窗）
進入 `backend/` 資料夾開啟命令提示字元（CMD）：

```cmd
:: 首次啟動建立虛擬環境並安裝相依套件
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt

:: 驗證資料庫連線與 6 Views / 3 SP
.venv\Scripts\python.exe check_database.py

:: 若需啟用第 12 階段 Gemini LLM 助理，請於本機 CMD 工作階段設定環境變數
:: ⚠️ 安全提醒：切勿將真實金鑰寫入任何程式碼、.env 或上傳至 GitHub！
set "GEMINI_API_KEY=<請於本機填入您自己的 Gemini API 金鑰>"

:: 啟動完整 12 支 API 伺服器（監聽 http://127.0.0.1:5000）
.venv\Scripts\python.exe llm_app.py
```

> 若暫不測試第 12 階段 Gemini LLM，可略過 `set "GEMINI_API_KEY=..."`（既有 11 支 API 仍可正常運作）。

### 步驟 3：啟動前端 React 開發伺服器（第二個 CMD 視窗）
進入 `frontend/` 資料夾開啟第二個 CMD 視窗：

```cmd
:: 首次啟動複製環境變數範本（VITE_USE_MOCK=false 表示串接本機後端）
copy .env.example .env

:: 安裝前端套件並啟動開發伺服器（預設 http://localhost:5173）
npm install
npm run dev
```

啟動完成後，開啟瀏覽器瀏覽 `http://localhost:5173` 即可操作完整系統（亦可於後端另一個 CMD 執行 `.venv\Scripts\python.exe test_api.py` 與 `test_llm_api.py` 執行 16 項端到端測試）。

---

## 四、Demo 影片與團隊資訊（待補）

- **Demo 操作展示影片連結**：`（待期末錄製完成後補上連結）`
- **專題組員名單與分工**：
  - 前端系統開發：`（待填寫組員姓名）`
  - 後端與資料庫開發：`（待填寫組員姓名）`
  - 書面報告與簡報整合：`（待填寫組員姓名）`
