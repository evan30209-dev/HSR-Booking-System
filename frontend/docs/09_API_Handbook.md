# 高鐵線上訂票系統｜前後端串接 API 文件

版本：第九階段（含第八階段 AI 推薦）  
技術：Python Flask / pyodbc / SQL Server Express  
用途：資工系資料庫期末專題，本機模擬系統。車次、票價與座位配置皆為測試資料，沒有真實金流。

## 1. 組員如何開始

### 已經建好資料庫的電腦

在 Backend 資料夾開啟 CMD，執行：

```cmd
.venv\Scripts\python.exe ai_app.py
```

若原本 app.py 正在執行，先在其 CMD 按 Ctrl+C。新版 ai_app.py 載入原有全部 API，並加入 AI API；不要同時啟動兩個。保持 CMD 開啟。

本機 API 基本網址：http://127.0.0.1:5000
健康檢查：http://127.0.0.1:5000/api/health

成功時應看見 ok:true、DatabaseName:HSR_Booking_Final、Stations:12、Trips:6、Seats:1770。

### 組員在另一台 Windows 電腦開發

127.0.0.1 只代表組員自己的電腦，不能直接連到 Jeremy 的電腦。交接包提供完整 SQL 初始化與 Python 程式，可在組員電腦上建立獨立測試環境；詳見包內 SETUP.txt。資料庫會是自己的測試資料，不會與 Jeremy 電腦上的訂單同步。

目前 Flask 只監聽本機 127.0.0.1，不是公開服務。若未來需要跨電腦連線，應另外規劃經授權的區域網路或部署方式、權限及 HTTPS；不必為課堂開發關閉防火牆或公開 SQL Server。

## 2. API 共通格式

成功：HTTP 200（查詢/取消/登入等）或 201（註冊/訂票）

```json
{"ok":true,"data":{}}
```

失敗：

```json
{"ok":false,"error":"座位區間重疊，請選擇其他座位","code":"SQL_51007"}
```

- GET 使用網址 query string；POST 有資料時使用 JSON，Content-Type: application/json。
- 需登入的 API 加上 Authorization: Bearer <token>。
- 成功內容在 data；可能是物件、陣列或空陣列。先判斷 HTTP 狀態與 ok。
- 請求的欄位多為 snake_case，例如 origin_id；回傳資料使用 PascalCase，例如 OriginStationID，大小寫不可任意改。
- 日期 YYYY-MM-DD；日期時間為 ISO 格式（模擬台灣本地時間，無時區後綴）。
- 金額為十進位字串，例如 "500.00"；車次是字串，例如 "0613"，保留前導零。
- 所有 ID 用正整數。不可假設 ID 就是車站順序，也不能硬編 TripID / SeatID / BookingID。
- 班次日期由 /api/dates 取得（測試日不一定等於現在）。
- 目前每次訂票建立一筆訂單及一張車票，沒有付款 API、多人同筆訂單 API 或真正對外訂票。
- token 為簽署的短效憑證，不是 JWT；有效 3600 秒。預設後端重啟後失效。登出由前端清除 token；不可把 token、真實密碼或個資寫入公開程式碼。

## 3. API 一覽表（11 個功能 API）

| Method | Path | 登入 | 參數 |
|---|---|---|---|
| GET | /api/health | 否 | 無 |
| GET | /api/stations | 否 | 無 |
| GET | /api/dates | 否 | 無 |
| GET | /api/trips | 否 | date, origin_id, destination_id |
| GET | /api/trips/{trip_id}/seats | 否 | origin_id, destination_id |
| POST | /api/register | 否 | name, email, password |
| POST | /api/login | 否 | email, password |
| GET | /api/bookings | 是 | 無 |
| POST | /api/bookings | 是 | trip_id, seat_id, origin_id, destination_id, passenger_name |
| POST | /api/bookings/{booking_id}/cancel | 是 | 無（可送 {}） |
| GET | /api/ai/recommend | 否 | origin, destination, preference, date（選填） |

另外 GET / 可查服務名稱與健康檢查路徑。

## 4. API 詳細合約

以下 data 內容的範例值僅用來說明格式；實際 ID、日期、座位、訂單由 API 回傳。

### 4.1 GET /api/health — 健康檢查

無參數。data 範例：

```json
{"DatabaseName":"HSR_Booking_Final","Stations":12,"Trips":6,"Seats":1770}
```

### 4.2 GET /api/stations — 車站列表

無參數。data 為陣列，每筆包含 StationID（整數）、StationName（字串）。

```json
[{"StationID":2,"StationName":"台北"},{"StationID":7,"StationName":"台中"}]
```

前端下拉選單使用 StationID 作為 value，StationName 作為顯示文字；實際會有 12 站。

### 4.3 GET /api/dates — 可查詢日期

無參數。data 為陣列，例如：

```json
[{"ServiceDate":"2026-12-06"},{"ServiceDate":"2026-12-07"}]
```

請以實際回傳日期為準；此日期屬於模擬時刻表。

### 4.4 GET /api/trips — 查詢班次

必填 query 參數：date（YYYY-MM-DD）、origin_id、destination_id。
例如 /api/trips?date=2026-12-06&origin_id=2&destination_id=7

data 為排序後的班次陣列，無符合班次時 data:[]，不是錯誤。

```json
[
  {
    "TripID":1,"TrainNumber":"0613","ServiceDate":"2026-12-06",
    "OriginStationID":2,"OriginStation":"台北",
    "DestinationStationID":7,"DestinationStation":"台中",
    "DepartureTime":"2026-12-06T08:17:00",
    "ArrivalTime":"2026-12-06T09:30:00",
    "TravelMinutes":73,"StandardPrice":"500.00","BusinessPrice":"750.00"
  }
]
```

以 TripID 進入選位頁。

### 4.5 GET /api/trips/{trip_id}/seats — 查詢座位

路徑 trip_id；必填 query origin_id、destination_id。
例如 /api/trips/1/seats?origin_id=2&destination_id=7

data 範例（Seats 只示範一筆）：

```json
{
  "TripID":1,"OriginStationID":2,"DestinationStationID":7,
  "TotalAvailable":588,"StandardPrice":"500.00","BusinessPrice":"750.00",
  "Seats":[{"SeatID":123,"CarNumber":1,"SeatNumber":"1A","SeatClass":"標準車廂","Available":true}]
}
```

- Seats 包含該列車全部座位，依 Available 顯示可選 / 已占用。
- SeatClass 為「標準車廂」或「商務車廂」；TotalAvailable 是兩種合計。
- 座位可分區間售出；查詢須附起迄站，不能只看整班車是否有人坐過。
- 只可送出 Available=true 的 SeatID，但最終仍以訂票 API 的交易檢查為準。

### 4.6 POST /api/register — 註冊

JSON：

```json
{"name":"測試會員","email":"frontend_test@example.com","password":"Demo1234!"}
```

name 最長 50、email 最長 100（ASCII 電子郵件）、password 8–128 字元（長度上限按 UTF-16 計）。成功 201，data 包含 UserID、UserName、Email，不回傳密碼或 token。重複 email 回 409 EMAIL_EXISTS。註冊後另呼叫登入。

### 4.7 POST /api/login — 登入

JSON：

```json
{"email":"test@example.com","password":"Demo1234!"}
```

data：

```json
{"token":"實際由伺服器簽發","expires_in":3600,"user":{"UserID":1,"UserName":"示範會員","Email":"test@example.com"}}
```

測試帳號 test@example.com、demo2@example.com，密碼皆 Demo1234!；僅課堂測試，勿改作真實帳號使用。登入失敗 401 INVALID_LOGIN。
後續訂單 API 的 header：Authorization: Bearer <實際 token>

### 4.8 GET /api/bookings — 查本人訂單

需要 token；無參數。data 是訂單陣列，按 BookingDate、BookingID 由新到舊排列。每筆帶有 Tickets 陣列。

訂單欄位：

| 欄位 | 意義 |
|---|---|
| BookingID | 訂單 ID |
| BookingDate | 訂單建立時間 |
| BookingStatus | Confirmed / Cancelled |
| TotalTickets | 原始票數 |
| ActiveTickets | 有效票數 |
| CancelledTickets | 取消票數 |
| OriginalAmount | 原始票面金額（字串） |
| ConfirmedTicketAmount | 仍有效之已確認票面金額（字串，非實收） |
| Tickets | 車票明細陣列 |

每筆 Tickets 欄位：BookingID、TicketID、PassengerName、TrainNumber、ServiceDate、OriginStation、DestinationStation、DepartureTime、ArrivalTime、CarNumber、SeatNumber、SeatClass、Price、TicketStatus（Active / Cancelled）。

使用 token 判定會員，不需在前端傳 UserID。

### 4.9 POST /api/bookings — 建立訂單

需要 token。JSON（座位 ID 須取自第 4.5 節的實際回傳）：

```json
{"trip_id":1,"seat_id":123,"origin_id":2,"destination_id":7,"passenger_name":"測試乘客"}
```

成功 201，data：

```json
{"BookingID":7,"TicketID":8,"Price":"500.00","BookingStatus":"Confirmed","Result":"訂票成功"}
```

票價由 SQL Server 計算，前端不傳 Price。重疊占位回 409 SQL_51007，應提示選其他座位並重新查詢。送出期間停用按鈕，避免重複點擊；若連線中斷，不要直接盲目重送，先查本人訂單確認結果。

### 4.10 POST /api/bookings/{booking_id}/cancel — 取消訂單

需要 token，路徑使用本人訂單的 BookingID，例如 /api/bookings/7/cancel。無 body 需求，也可送 {}。

成功 200，data：

```json
{"BookingID":7,"BookingStatus":"Cancelled","CancelledTickets":1,"Result":"訂單已取消"}
```

取消後保留歷史紀錄，釋放座位，再重新查訂單與座位。不是自己的訂單或不存在，回 404 SQL_51008。

### 4.11 GET /api/ai/recommend — AI 智慧班次推薦

必填 query：origin（車站名稱）、destination（車站名稱）、preference（中文偏好）。
選填 date（YYYY-MM-DD）；省略時選取該區間資料庫最早測試日期。

例如 /api/ai/recommend?origin=台北&destination=台中&preference=我想最快到達&date=2026-12-06

與一般班次查詢不同：這支 API 收站名，而非站 ID。建議用 /api/stations 回傳名稱。

| 偏好範例 | Intent | 排序方法 |
|---|---|---|
| 我想最快到達 | fastest | 最短車程；同車程較早出發 |
| 最早出發 | earliest | 最早出發 |
| 我想晚一點出發 | latest | 最晚出發 |
| 我想省錢 | cheapest | 最低標準票價；同價較早出發 |
| 我希望有更多空位 | most_seats | 最多可用標準座位；同數較早出發 |

data 欄位：

- Model：character n-gram + cosine 1-NN
- Intent：分類標籤
- Preference：中文分類名稱
- Similarity：相似度分數（不是模型準確率或成功機率）
- MatchedExample：最接近的訓練句子
- ServiceDate：本次查詢日期
- Recommendation：推薦班次物件；無可用班次時 null
- Candidates：排序後的可用班次陣列；可能為空
- Notice：模擬資料、正式訂票時重新確認座位的提醒

每一候選班次包含：TripID、TrainNumber、ServiceDate、OriginStationID、DestinationStationID、OriginStation、DestinationStation、DepartureTime、ArrivalTime、TravelMinutes、StandardPrice、AvailableStandardSeats。AI 只推薦有標準車廂空位的班次；選定後仍使用原本的座位查詢及訂票 API。

例：台北到台中、2026-12-06 的兩個班次均為 73 分鐘，因此最快模式推薦 0613（08:17 出發）。若選最晚出發，推薦 0809（10:47 出發）。此為已驗證的模擬時刻；餘位會隨訂單變化。

這是小型 1-NN 文字分類模型，使用人工標記句子；不支援完整語意、多重條件或聊天問答。低相似度回 400。不同文字可能誤分類，介面應顯示辨識結果供使用者確認。

## 5. 常見錯誤與前端處理

| HTTP | code | 前端處理 |
|---|---|---|
| 400 | BAD_REQUEST / SQL_51001 / SQL_51002 / SQL_51005 | 提示輸入內容、起迄站、座位或班次不合法 |
| 401 | UNAUTHORIZED / INVALID_LOGIN / SQL_51004 | 未登入或 token 失效時重新登入；登入失敗提示密碼錯誤 |
| 404 | ROUTE_NOT_FOUND / SQL_51008 | 查無區間或不能操作該訂單 |
| 409 | EMAIL_EXISTS | 提示電子郵件已被註冊 |
| 409 | SQL_51006 | 提示班次停售並重新查詢 |
| 409 | SQL_51007 | 座位被訂走；刷新選位 |
| 503 | SQL_51003 | 系統繁忙，先確認訂單再重試 |
| 500 | DATABASE_ERROR / NO_RESULT | 顯示操作失敗或未確認；通知後端組員 |
| 404 | HTTP_404 | 檢查網址是否正確，AI 路徑要用 ai_app.py 啟動 |

## 6. 串接 JavaScript 範例（可移植至 React/Vue 或原生 JS）

注意：下例以相同來源或前端開發代理為前提，直接跨來源 fetch 目前會遇到 CORS。
所有 API 程式只需相對網址 /api/...。

```javascript
let token = null;

async function api(path, {method = "GET", payload, auth = false} = {}) {
  const headers = {};
  if (payload !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    if (!token) throw new Error("請先登入");
    headers.Authorization = "Bearer " + token;
  }
  const response = await fetch(path, {
    method, headers,
    ...(payload === undefined ? {} : {body: JSON.stringify(payload)})
  });
  const json = await response.json();
  if (!response.ok || !json.ok) {
    const error = new Error(json.error || "API 錯誤");
    error.status = response.status;
    error.code = json.code;
    throw error;
  }
  return json.data;
}

async function login(email, password) {
  const data = await api("/api/login", {method:"POST", payload:{email,password}});
  token = data.token;
  return data.user;
}

async function searchTrips(day, originId, destinationId) {
  const params = new URLSearchParams({
    date:day, origin_id:originId, destination_id:destinationId
  });
  return api("/api/trips?" + params);
}

async function searchSeats(tripId, originId, destinationId) {
  const params = new URLSearchParams({origin_id:originId,destination_id:destinationId});
  return api("/api/trips/" + tripId + "/seats?" + params);
}

async function book(tripId, seatId, originId, destinationId, passengerName) {
  return api("/api/bookings", {method:"POST",auth:true,payload:{
    trip_id:tripId, seat_id:seatId, origin_id:originId,
    destination_id:destinationId, passenger_name:passengerName
  }});
}

async function getBookings() {
  return api("/api/bookings", {auth:true});
}

async function cancelBooking(bookingId) {
  return api("/api/bookings/" + bookingId + "/cancel", {method:"POST",auth:true});
}

async function recommend(origin, destination, preference, day) {
  const params = new URLSearchParams({origin,destination,preference});
  if (day) params.set("date", day);
  return api("/api/ai/recommend?" + params);
}
```

### 使用 Vite 的組員（適用於 Vite 專案，非必要）

將下面 server.proxy 的設定合併到既有 vite.config.js，不要覆蓋現有的 framework plugin。
代理將前端開發伺服器的 /api 轉送至同一台電腦的 Flask。

```javascript
server: {
  proxy: {
    "/api": { target: "http://127.0.0.1:5000", changeOrigin: true }
  }
}
```

重新啟動前端開發伺服器。若不用 Vite，請前端組員設定其開發工具的同來源代理，或者把靜態前端與 API 部署於相同來源。不要用 file:// 直接開 HTML 再跨來源 fetch；也不要使用 mode:"no-cors" 或停用瀏覽器安全機制。

## 7. 頁面與串接順序

1. 登入 / 註冊頁：register、login。
2. 查詢班次頁：stations + dates → trips。
3. AI 推薦區：ai/recommend → 選擇 Recommendation 或 Candidates。
4. 選位頁：trips/{trip_id}/seats。
5. 訂票確認頁：bookings POST（先登入，送單後顯示結果）。
6. 我的訂單頁：bookings GET → cancel POST → 重新整理。

## 8. 交接驗收清單

後端負責人已回報：01–06 SQL 測試成功、核心 API 11 項 PASS、AI 文字分類 6 項 PASS、AI 班次 API 情境測試成功。原本 test_api.py 不含註冊測試。前端實際串接尚待組員驗證。

- [ ] 前端能讀取 12 個車站及可乘車日期。
- [ ] 台北到台中的模擬班次列表正確。
- [ ] 會員註冊與登入；錯誤密碼會被拒絕。
- [ ] 可用座位可選，已占用座位不可選。
- [ ] 正常下單、顯示 BookingID 與正確票價。
- [ ] 同座同區間第二次下單會被拒絕。
- [ ] 未登入不可讀取訂單、不可取消他人訂單。
- [ ] 本人訂單能取消並釋放座位。
- [ ] AI 偏好可切換；推薦結果可帶入選位。
- [ ] 登入過期與查無資料時有明確提示。

不要將模擬測試結果宣稱為正式高鐵售票系統、模型準確率或已上線服務。
