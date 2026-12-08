# 高鐵線上訂票模擬系統

資工系資料庫系統概論期末專題模擬系統，無真實金流，車次與票價皆為測試資料。

## 一、系統架構

本系統於本機運行，採前後端分離架構：

- **前端（`frontend/`）**：React + TypeScript + Tailwind CSS + Vite（`http://localhost:5173`），透過 Vite Proxy 將 `/api` 請求轉發至本機後端。
- **後端（`backend/`）**：Python Flask RESTful API（`http://127.0.0.1:5000`），透過 `pyodbc` 與 ODBC Driver 18 連接 SQL Server，提供訂票、查詢與 AI 班次推薦功能。
- **資料庫（SQL Server Express）**：`HSR_Booking_Final`，包含 9 張資料表、6 個 View、3 個預存程序（含區間重疊檢查與交易鎖）、1 個異動稽核 Trigger 與覆蓋索引。

## 二、資料夾結構

| 資料夾 | 說明 |
|---|---|
| [`frontend/`](./frontend) | React + TypeScript 前端介面（班次查詢、12 節車廂選位、訂票確認、我的訂單、AI 推薦與專題說明頁）。 |
| [`backend/`](./backend) | Python Flask 後端伺服器（`app.py`、`ai_app.py`、`llm_app.py`、`db.py`）與測試腳本（`test_api.py`、`test_llm_api.py`）。 |
| [`Database/`](./Database) | 全部 9 支 SQL 腳本，涵蓋建表、測試資料、查詢、預存程序、View、索引與稽核 Trigger。 |
| [`Documentation/`](./Documentation) | 專題書面報告、期末簡報、海報、ER Diagram 與 AI 使用報告等文件。 |

## 三、本機啟動步驟（Windows）

### 環境需求
- SQL Server Express（`localhost\SQLEXPRESS`）與 SSMS
- ODBC Driver 18 for SQL Server
- Python 3.12+、Node.js 20+

### 1. 建立資料庫
在 SSMS 以 Windows 驗證連線至 `localhost\SQLEXPRESS`，依序執行 `Database/` 內的腳本：
1. `01_CreateDatabase.sql`
2. `02_InsertData.sql`
3. `04_BookingSystem.sql`
4. `05_Views.sql`
5. `06_Indexes.sql`
6. `10_SQL_Requirements.sql`
7. `11_BookingAudit.sql`

### 2. 啟動後端（CMD 1）
切換到 `backend/` 資料夾後執行：

```cmd
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe check_database.py

:: 若要使用 AI 助理功能，請先設定金鑰（僅測一般訂票可略過）
set "GEMINI_API_KEY=AI金鑰"

.venv\Scripts\python.exe llm_app.py
```

### 3. 啟動前端（CMD 2）
切換到 `frontend/` 資料夾後執行：

```cmd
copy .env.example .env
npm install
npm run dev
```

啟動後於瀏覽器開啟 `http://localhost:5173` 即可使用；如需驗證 API 功能，可另開終端機在 `backend/` 執行 `test_api.py` 與 `test_llm_api.py` 測試腳本。

## 四、Demo 影片與團隊分工

- **Demo 操作展示影片**：https://drive.google.com/file/d/1Eek9mXIlRb5atVvazId0MmmlYsB93O7u/view?usp=drive_link
- **專題組員與分工**：
  - 前端開發：賴昱誠
  - 後端與資料庫開發：林子荃
  - 書面報告：吳承濂
  - 專題報告者：吳羽程
