# 高鐵線上訂票模擬系統｜系統架構與資料庫設計規格書

> **文件用途**：供書面報告組員撰寫 Ch.1 Introduction、Ch.2 System Architecture、Ch.3 Database Design、Ch.4 Implementation 之權威技術依據。所有表名、欄位型態、約束名稱、API 路徑與筆數均 100% 擷取自專案實際原始碼（`HSR_Booking_Final`）。

---

## 一、Client-Server 三層式系統架構（Three-Tier Architecture）

本專題採用標準的本機 **Client-Server 三層式架構**，全程於單機閉環網路環境（`localhost` / `127.0.0.1`）運行與驗證，**未使用 `ngrok` 或任何外部 Tunneling 穿透服務**，確保資料庫與開發中 API 不暴露於公網。

```text
[ 展示層 Presentation Tier ]
  React 19 + TypeScript 5 + Tailwind CSS + Vite 6 (http://localhost:5173)
  │  統一呼叫相對路徑 /api/...（透過 Vite Dev Server Proxy 同源轉發，避免 CORS）
  ▼
[ 應用邏輯層 Application Tier ]
  Python 3.14 + Flask 3.x RESTful API (http://127.0.0.1:5000)
  ├── app.py     ：核心 10 支會員、班次、選位、訂票與取消 API
  ├── ai_app.py  ：第 11 支離線字元 n-gram + Cosine 1-NN 智慧推薦 API
  └── llm_app.py ：第 12 支 Gemini LLM 結構化語意解析助理 API（外部 HTTPS 呼叫 Google Gemini API）
  │  pyodbc + ODBC Driver 18 for SQL Server（Windows 驗證、autocommit=True、全參數化 ? 查詢）
  ▼
[ 資料儲存與交易層 Data Tier ]
  Microsoft SQL Server Express (localhost\SQLEXPRESS — 資料庫：HSR_Booking_Final)
  ├── 9 張正規化資料表（含第 11 階段 BookingAuditLog）
  ├── 6 個檢視表 Views（封裝複雜多表 JOIN 與區間計算）
  ├── 3 個預存程序 Stored Procedures（sp_getapplock 排他交易鎖 + 區間重疊檢查 + 後端計價）
  ├── 1 個觸發程序 Trigger（trg_Bookings_Audit 自動寫入訂單狀態異動稽核）
  └── 6 個非叢集索引 Nonclustered Indexes（含 01 階段 3 個基礎索引 + 06 階段 3 個覆蓋索引）
```

### 1.1 各層關鍵技術決策
1. **前端展示層（`frontend/`）**：
   - 以 React + TypeScript 嚴格定義 Request（`snake_case`）與 Response（`PascalCase`）型別，杜絕前後端欄位大小寫不一致。
   - 於 `vite.config.ts` 設定 `server.proxy["/api"] -> http://127.0.0.1:5000`（`changeOrigin: true`），嚴守瀏覽器同源安全策略，不使用 `mode: "no-cors"`。
   - 支援 `.env` 之 `VITE_USE_MOCK` 環境變數，可於「高擬真前端模擬層」與「真實 Flask + SQL Server 後端」間無縫切換。
   - 實作完整防呆：Loading / Empty / Error / Success 四狀態、訂票送出鎖定防連點、取消訂單二次確認彈窗、任一受保護 API 回傳 `401` 立即清除 `localStorage` 並導回登入頁。
2. **後端應用層（`backend/`）**：
   - 採漸進式模組擴充：`llm_app.py` 載入 `ai_app.py` 與 `app.py`，單一入口即可提供全部 **12 支功能 API**。
   - **安全驗證**：密碼以 `werkzeug.security` 之 PBKDF2-SHA256 加鹽雜湊（600,000 次迭代）儲存於 `Users.PasswordHash`；登入憑證採用 `itsdangerous.URLSafeTimedSerializer` 簽發 3,600 秒有效之短效憑證（Bearer Token），訂單 API 強制由 Token 解析 `UserID`，不接受前端傳入 `UserID` 或 `Price`。
   - **防 SQL Injection 與交易邊界控制**：`db.py` 設定 `autocommit=True`，使 Python 不預先開啟外層隱含交易，將交易控制權完整交由 SQL Server 預存程序；`app.py` 之 `query(sql, *params)` 強制使用 `?` 參數化查詢，並將 SQL Server 自訂錯誤碼 `51001`～`51008` 轉譯為對應之 HTTP 400 / 401 / 404 / 409 / 503 JSON 回應。
3. **12 支 RESTful API 總覽表**：

| # | Method | API 路徑 | 需登入 | 後端對應資料物件（View / SP / Table） | 功能說明 |
|---|---|---|---|---|---|
| 1 | `GET` | `/api/health` | 否 | `Stations`, `Trips`, `Seats` | 系統與資料庫連線健康檢查 |
| 2 | `GET` | `/api/stations` | 否 | `dbo.Stations` | 取得全線 12 座高鐵車站清單 |
| 3 | `GET` | `/api/dates` | 否 | `dbo.Trips` | 動態取得 `Scheduled` 可售乘車日期 |
| 4 | `GET` | `/api/trips` | 否 | `dbo.vw_TripRoutes` | 依日期與起迄站 ID 查詢班次與票價 |
| 5 | `GET` | `/api/trips/<trip_id>/seats` | 否 | `vw_TripRoutes`, `Seats`, `vw_ActiveTicketRanges` | 查詢指定班次與乘車區間之 590 席即時空位 |
| 6 | `POST` | `/api/register` | 否 | `INSERT dbo.Users (OUTPUT)` | 註冊會員（PBKDF2 雜湊、重複信箱回 409） |
| 7 | `POST` | `/api/login` | 否 | `SELECT dbo.Users` | 驗證密碼並簽發 3,600 秒短效 Token |
| 8 | `GET` | `/api/bookings` | 是 | `vw_BookingSummary`, `vw_TicketDetails` | 查詢本人訂單彙總與車票明細 |
| 9 | `POST` | `/api/bookings` | 是 | `EXEC dbo.usp_CreateBooking` | 排他鎖交易內檢查衝突、後端計價並建立訂單與車票 |
| 10 | `POST` | `/api/bookings/<id>/cancel` | 是 | `EXEC dbo.usp_CancelBooking` | 驗證本人權限後軟刪除訂單與車票，立即釋放區間座位 |
| 11 | `GET` | `/api/ai/recommend` | 否 | 1-NN 模型 + `vw_TripRoutes` + `vw_ActiveTicketRanges` | 離線字元 n-gram 偏好分類與標準車廂餘位排序推薦 |
| 12 | `POST` | `/api/ai/chat` | 否 | Gemini API + `vw_TripRoutes` + `vw_ActiveTicketRanges` | 第 12 階段自然語言結構化解析 + SQL 事實驗證助理 |

---

## 二、資料庫結構與 9 張正規化資料表（Database Schema & Data Dictionary）

資料庫名稱：**`HSR_Booking_Final`**（定序支援繁體中文 `NVARCHAR`，建置於 `01_CreateDatabase.sql`、`10_SQL_Requirements.sql`、`11_BookingAudit.sql`）。

### 2.1 九張資料表總覽與關聯（ER 架構摘要）

| 編號 | 資料表名稱 | 中文定位 | 主鍵（PK） | 外鍵（FK）參照目標 | 初始種子筆數 |
|---|---|---|---|---|---|
| 1 | `dbo.Users` | 會員資料表 | `UserID` | 無 | 3 筆 |
| 2 | `dbo.Stations` | 高鐵車站表 | `StationID` | 無 | 12 筆 |
| 3 | `dbo.Trains` | 實體列車編組表 | `TrainID` | 無 | 3 筆（`700T`） |
| 4 | `dbo.Trips` | 每日行駛班次表 | `TripID` | `TrainID` → `Trains(TrainID)` | 6 筆（2 日 × 3 班） |
| 5 | `dbo.Seats` | 實體列車座位配置表 | `SeatID` | `TrainID` → `Trains(TrainID)` | 1,770 筆（590 席 × 3 列） |
| 6 | `dbo.TripStops` | 班次沿途停靠時刻表 | `(TripID, StationID)` 複合主鍵 | `TripID` → `Trips(TripID)`<br>`StationID` → `Stations(StationID)` | 72 筆（6 班 × 12 站） |
| 7 | `dbo.Bookings` | 訂單主檔 | `BookingID` | `UserID` → `Users(UserID)` | 3 筆（2 確認、1 取消） |
| 8 | `dbo.Tickets` | 乘客車票明細檔 | `TicketID` | `BookingID` → `Bookings(BookingID)`<br>`TripID` → `Trips(TripID)`<br>`SeatID` → `Seats(SeatID)`<br>`(TripID, OriginStationID)` → `TripStops`<br>`(TripID, DestinationStationID)` → `TripStops` | 4 筆（3 有效、1 取消） |
| 9 | `dbo.BookingAuditLog` | 訂單狀態異動稽核表 | `AuditID` | `BookingID` → `Bookings(BookingID)` | 隨 Trigger 動態寫入 |

---

### 2.2 完整資料字典（Data Dictionary）

#### 表 1：`dbo.Users`（會員資料表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件（PK / FK / UQ / CK） | 欄位說明 |
|---|---|---|---|---|---|
| `UserID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Users` (Primary Key) | 會員唯一識別碼 |
| `UserName` | `NVARCHAR(50)` | NOT NULL | 無 | `CK_Users_UserName_NotBlank`：`LEN(LTRIM(RTRIM(UserName))) > 0`（第 10 階段 `ALTER TABLE` 新增） | 會員姓名 |
| `Email` | `VARCHAR(100)` | NOT NULL | 無 | `UQ_Users_Email` (Unique) | 登入電子郵件帳號（唯一） |
| `PasswordHash` | `VARCHAR(255)` | NOT NULL | 無 | 無 | PBKDF2-SHA256 加鹽密碼雜湊字串 |
| `Phone` | `VARCHAR(20)` | NULL | NULL | 無 | 聯絡電話（選填） |

#### 表 2：`dbo.Stations`（高鐵車站表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `StationID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Stations` (Primary Key) | 車站唯一識別碼（不作為行車順序依據） |
| `StationName` | `NVARCHAR(50)` | NOT NULL | 無 | `UQ_Stations_Name` (Unique) | 車站中文名稱（南港、台北…左營共 12 站） |

#### 表 3：`dbo.Trains`（實體列車編組表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `TrainID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Trains` (Primary Key) | 實體列車編組識別碼 |
| `TrainModel` | `NVARCHAR(50)` | NOT NULL | 無 | 無 | 列車機型（如 `700T`） |

#### 表 4：`dbo.Trips`（每日行駛班次表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `TripID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Trips` (Primary Key) | 班次唯一識別碼 |
| `TrainID` | `INT` | NOT NULL | 無 | `FK_Trips_Trains` → `Trains(TrainID)` | 指派執勤之實體列車編組 |
| `TrainNumber` | `VARCHAR(10)` | NOT NULL | 無 | `UQ_Trips_Number_Date (TrainNumber, ServiceDate)` | 車次號碼字串（保留前導零，如 `'0613'`, `'0809'`, `'0650'`） |
| `ServiceDate` | `DATE` | NOT NULL | 無 | 同上複合唯一約束 | 發車營運日期（`YYYY-MM-DD`） |
| `TripStatus` | `VARCHAR(20)` | NOT NULL | `'Scheduled'` | `DF_Trips_Status`、`CK_Trips_Status IN ('Scheduled', 'Cancelled', 'Completed')` | 班次營運狀態 |

#### 表 5：`dbo.Seats`（實體列車座位配置表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `SeatID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Seats` (Primary Key) | 實體座位唯一識別碼 |
| `TrainID` | `INT` | NOT NULL | 無 | `FK_Seats_Trains` → `Trains(TrainID)` | 所屬實體列車識別碼 |
| `CarNumber` | `INT` | NOT NULL | 無 | `CK_Seats_Car`：`BETWEEN 1 AND 12`；`UQ_Seats_Train_Car_Number (TrainID, CarNumber, SeatNumber)` | 車廂編號（第 1～12 車） |
| `SeatNumber` | `VARCHAR(10)` | NOT NULL | 無 | 同上複合唯一約束 | 排數與座位字母（如 `'1A'`～`'10E'`；第 6 車商務車廂無 B 座） |
| `SeatClass` | `NVARCHAR(20)` | NOT NULL | 無 | `CK_Seats_Class`：`IN (N'標準車廂', N'商務車廂')` | 車廂艙等（第 6 車為商務車廂 40 席，其餘 11 車標準車廂各 50 席，單列車 590 席） |

#### 表 6：`dbo.TripStops`（班次沿途停靠時刻表）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `TripID` | `INT` | NOT NULL | 無 | `PK_TripStops (TripID, StationID)`、`FK_TripStops_Trips` → `Trips(TripID)` | 所屬班次識別碼 |
| `StationID` | `INT` | NOT NULL | 無 | `PK_TripStops (TripID, StationID)`、`FK_TripStops_Stations` → `Stations(StationID)` | 停靠車站識別碼 |
| `StopOrder` | `INT` | NOT NULL | 無 | `UQ_TripStops_Order (TripID, StopOrder)`、`CK_TripStops_Order (StopOrder > 0)` | 該班次行駛方向之停靠站序（南下與北上皆由 1 遞增，決定合法方向與區間） |
| `ArrivalTime` | `DATETIME2` | NULL | NULL | `CK_TripStops_Times`：到發時間至少其一非空，且同時存在時 `ArrivalTime <= DepartureTime` | 到站時間（起點首站為 `NULL`） |
| `DepartureTime` | `DATETIME2` | NULL | NULL | 同上 | 發車時間（終點末站為 `NULL`） |

#### 表 7：`dbo.Bookings`（訂單主檔）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `BookingID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Bookings` (Primary Key) | 訂單唯一識別碼 |
| `UserID` | `INT` | NOT NULL | 無 | `FK_Bookings_Users` → `Users(UserID)` | 下單會員識別碼 |
| `BookingDate` | `DATETIME2` | NOT NULL | `SYSDATETIME()` | `DF_Bookings_Date` | 訂單建立時間 |
| `BookingStatus` | `VARCHAR(20)` | NOT NULL | `'Pending'` | `DF_Bookings_Status`、`CK_Bookings_Status IN ('Pending', 'Confirmed', 'Cancelled')` | 訂單狀態（取消採更新為 `'Cancelled'` 保留歷史） |

#### 表 8：`dbo.Tickets`（乘客車票明細檔）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `TicketID` | `INT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_Tickets` (Primary Key) | 車票唯一識別碼 |
| `BookingID` | `INT` | NOT NULL | 無 | `FK_Tickets_Bookings` → `Bookings(BookingID)` | 所屬訂單識別碼 |
| `TripID` | `INT` | NOT NULL | 無 | `FK_Tickets_Trips` → `Trips(TripID)` | 搭乘班次識別碼 |
| `SeatID` | `INT` | NOT NULL | 無 | `FK_Tickets_Seats` → `Seats(SeatID)` | 劃位之實體座位識別碼 |
| `OriginStationID` | `INT` | NOT NULL | 無 | `FK_Tickets_OriginStop (TripID, OriginStationID)` → `TripStops(TripID, StationID)` | 上車起站（複合外鍵強制該班次必停靠此站） |
| `DestinationStationID` | `INT` | NOT NULL | 無 | `FK_Tickets_DestinationStop (TripID, DestinationStationID)` → `TripStops(TripID, StationID)`、`CK_Tickets_DifferentStations (Origin <> Destination)` | 下車迄站（複合外鍵強制該班次必停靠此站且異於起站） |
| `PassengerName` | `NVARCHAR(50)` | NOT NULL | 無 | 無 | 乘車人姓名 |
| `Price` | `DECIMAL(10,2)` | NOT NULL | 無 | `CK_Tickets_Price (Price >= 0)` | 票面金額（由預存程序依站距與艙等計算寫入） |
| `TicketStatus` | `VARCHAR(20)` | NOT NULL | `'Active'` | `DF_Tickets_Status`、`CK_Tickets_Status IN ('Active', 'Cancelled')` | 車票狀態（`'Cancelled'` 即釋放該乘車區間） |

#### 表 9：`dbo.BookingAuditLog`（訂單狀態異動稽核表，第 11 階段新增）
| 欄位名稱 | 資料型態 | 允許 NULL | 預設值 | 約束條件 | 欄位說明 |
|---|---|---|---|---|---|
| `AuditID` | `BIGINT IDENTITY(1,1)` | NOT NULL | 自動遞增 | `PK_BookingAuditLog` (Primary Key) | 稽核流水號 |
| `BookingID` | `INT` | NOT NULL | 無 | `FK_BookingAuditLog_Bookings` → `Bookings(BookingID)` | 異動之訂單編號 |
| `EventType` | `VARCHAR(20)` | NOT NULL | 無 | `CK_BookingAuditLog_Status`（`'Created'` 時 `OldStatus IS NULL`；`'StatusChanged'` 時 `OldStatus <> NewStatus`） | 事件類型（`'Created'` 或 `'StatusChanged'`） |
| `OldStatus` | `VARCHAR(20)` | NULL | NULL | 同上 | 異動前狀態（新建時為 `NULL`） |
| `NewStatus` | `VARCHAR(20)` | NOT NULL | 無 | 同上（限 `'Pending'`, `'Confirmed'`, `'Cancelled'`） | 異動後狀態 |
| `ChangedAt` | `DATETIME2` | NOT NULL | `SYSDATETIME()` | `DF_BookingAuditLog_ChangedAt` | 異動發生精確時間 |

---

## 三、正規化設計理由（Normalization Analysis: 1NF → 3NF / BCNF）

1. **第一正規化（1NF — 消除重複群組與多值屬性）**：
   - 每張資料表的所有欄位皆為不可再分割之原子值（Atomic Values）。
   - 一筆訂單可包含多張車票（例如 `02_InsertData.sql` 中 `BookingID=1` 包含王小明與同行者 2 張車票），不將 `Seat1, Seat2` 塞入 `Bookings`，而是拆分為 `Bookings`（訂單主檔）與 `Tickets`（車票明細檔）。
   - 一班列車沿途停靠 12 站，不將各站時刻橫向展開為 `Stop1Time...Stop12Time`，而是拆出關聯表 `TripStops (TripID, StationID)`。

2. **第二正規化（2NF — 消除部分函數相依）**：
   - 複合主鍵表 `TripStops` 以 `(TripID, StationID)` 為主鍵：其中 `StopOrder`、`ArrivalTime`、`DepartureTime` 皆完全相依於「特定班次在特定車站」之組合；而車站名稱 `StationName` 僅相依於 `StationID`，故獨立存放於 `Stations` 表；車次號碼 `TrainNumber` 與日期 `ServiceDate` 僅相依於 `TripID`，故獨立存放於 `Trips` 表，徹底消除部分函數相依。

3. **第三正規化與 BCNF（3NF — 消除遞移函數相依）**：
   - **分離實體列車 `Trains`、`Seats` 與營運班次 `Trips`**：一組 `700T` 實體列車固定擁有 12 節車廂共 590 個實體座位，若將 590 筆座位在每天每個班次重複複製，不僅造成龐大資料冗餘，更改車廂配置時更會引發更新異常（Update Anomaly）。拆分為 `Trains (1) ──< Seats (590)` 與 `Trains (1) ──< Trips (N)` 後，3 組列車僅需固定維護 1,770 筆座位定義，所有非主鍵屬性均直接相依於候選鍵且無遞移相依，符合 3NF 與 BCNF。
   - `Tickets` 表不冗餘儲存 `OriginStationName`、`TrainNumber` 或 `CarNumber`，一律透過外鍵連結 `Stations`、`Trips`、`Seats`，並利用 `vw_TicketDetails` 檢視表於查詢時動態組合。

4. **關鍵設計決策：為何不在 `Seats` 表加上 `IsBooked` 欄位，而拆出 `Tickets` 記錄起迄站序？**
   - **原因一（跨日跨班次複用）**：`Seats` 代表實體車廂內的物理座椅，同一組列車（`TrainID=1`）在第一天與第二天分別執勤不同 `TripID`，座位是否售出與 `TripID` 有關，並非 `SeatID` 的屬性。
   - **原因二（支援高鐵區間分段售票 Segment-based Allocation）**：高鐵長途列車允許同一班次、同一座位由不同旅客分段搭乘。例如 `02_InsertData.sql` 中，第一天 `0613` 車次的第 1 車 `1A` 座位，`Booking1` 購買「台北 → 台中」（停靠序 `[2, 7)`），`Booking2` 購買「台中 → 左營」（停靠序 `[7, 12)`）。兩者端點於台中交接而不重疊（`2 < 12 AND 7 > 7` 為假，無衝突），同一物理座位可合法售出兩張區間票。若在 `Seats` 或 `(TripID, SeatID)` 上只設單一 `IsBooked = 1` 布林值，只要有人買「台北 → 板橋」，「板橋 → 左營」整段就會被鎖死無法販售。
   - **原因三（嚴密資料完整性與歷史稽核）**：`Tickets` 透過兩組複合外鍵 `(TripID, OriginStationID)` 與 `(TripID, DestinationStationID)` 參照 `TripStops(TripID, StationID)`，在資料庫層保證車票起迄站「必定是該班次實際有停靠的車站」，再由 `usp_CheckSeatConflict` 以半開區間 `[StartOrder, EndOrder)` 檢查重疊，取消時僅將 `TicketStatus` 改為 `'Cancelled'`，兼顧分段售票彈性與完整歷史保留。

---

## 四、AI 雙模式架構與防幻覺（Grounding）設計

本系統於後端實作兩階段演進之 AI 輔助查詢架構，兩者並存於前端 `/ai-recommend` 雙頁籤，供使用者與口試委員對照比較：

### 4.1 模式一：離線輕量級字元 n-gram + Cosine 1-NN 推薦（第 08 階段 `ai_app.py`）
- **特徵工程**：不依賴外部雲端 API 或龐大中文斷詞套件，將使用者輸入正規化（轉小寫、去除標點、「臺」轉「台」）後，同時抽取 **字元 1-gram 與相鄰 2-gram（Bigram）** 詞頻向量。
- **分類與拒答機制**：內建五大乘車意圖（`fastest` 最短車程、`earliest` 最早出發、`latest` 最晚出發、`cheapest` 最低標準票價、`most_seats` 最多可用標準座位）共 35 句人工標記語料，以餘弦相似度（Cosine Similarity）取最近鄰（1-NN）。若最高相似度 `< 0.20`（如無意義亂碼 `xyz123`），立即回傳 `HTTP 400 BAD_REQUEST` 拒絕盲目猜測。
- **資料庫耦合**：分類出意圖後，直接查詢 `dbo.vw_TripRoutes` 與 `dbo.vw_ActiveTicketRanges` 計算即時標準車廂餘位，排除滿座班次後依意圖精確排序。

### 4.2 模式二：Gemini LLM 自然語言結構化解析 + SQL Server 事實驗證（第 12 階段 `llm_app.py`）
針對更複雜的自然語言句子（同時包含起站、迄站、指定或省略日期、口語化偏好，或詢問用法／缺漏資訊），第 12 階段引入 Google Gemini API（預設模型 `gemini-3.5-flash-lite`），並採取嚴格的 **「語意解析與事實查詢分離」防幻覺架構**：

1. **非向量 RAG、絕不讓 LLM 生成 SQL（Text-to-JSON, Never Text-to-SQL）**：
   - 後端僅將「台灣當日日期、12 個公開站名清單、資料庫可售日期清單、使用者輸入句子（限 300 字）」傳送至 Gemini，並透過 `generationConfig.responseSchema` 強制模型僅能輸出固定五欄位的結構化 JSON：`{ action, origin, destination, date, preference }`。
   - 模型在 System Instruction 被嚴格限制將使用者輸入視為純資料（防範 Prompt Injection），不可生成 SQL、車次、時刻或票價。
2. **Python 白名單驗證（Zero-Trust Validation）**：
   - `validated()` 函式將 Gemini 回傳視為不可信外部輸入，逐一檢查型別、長度、`action` 列舉值（`search` / `help` / `unsupported`）與 `preference` 列舉值；不合法即拋出 `502 LLM_BAD_RESPONSE`。
   - 檢查起迄站是否為真實存在的不同車站（缺漏或無效則回傳 `Status: "clarify"` 請使用者補充）；檢查指定日期是否存在於 `dbo.Trips`（若指定如 `2099-01-01` 等無班次日期，直接回傳 `Status: "no_service"`，**絕不自動偷換日期或捏造班次**）。
3. **SQL Server 事實驗證與模板化回覆（Database Grounding）**：
   - 唯有通過上述檢核後，才將已驗證之 `(day, origin, dest)` 帶入固定參數化 SQL（`ROUTE_SQL`）查詢 `vw_TripRoutes` 與即時標準車廂空位。
   - 最終呈現給使用者的 `Reply` 文字，完全由 Python 根據 **SQL Server 實際回傳的車次、起迄時刻、車程分鐘數、票價與餘位數** 格式化組裝而成，徹底消除大型語言模型編造車次與票價之幻覺風險。
4. **金鑰隔離、並行限流與權限邊界**：
   - `GEMINI_API_KEY` 僅由後端行程環境變數讀取，前端程式碼與 `.env` 絕不持有任何 API 金鑰；以 `BoundedSemaphore(2)` 控制本機最大並行呼叫數（超限回 `429 LLM_BUSY`）；且 LLM 僅具唯讀查詢推薦權限，實際選位與下單仍必須回到既有前端選位頁並經由 `usp_CreateBooking` 交易完成。
