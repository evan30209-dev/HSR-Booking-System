# 第 12 階段：LLM 智慧高鐵助理（增量套件）

- 原本的 SQL、app.py、ai_app.py、/api/ai/recommend 完全不修改。
- 只增加 `llm_app.py` 與 `test_llm_api.py`；放到既有 Backend 目錄。
- 新啟動入口是 llm_app.py，同時提供所有原 API 和新路由。
- 不需要新 Python 套件。使用標準函式庫 urllib 呼叫 Google Gemini API。
- 需要可使用 Gemini API 的金鑰與網路。免費額度取決於模型、帳戶與地區；若已啟用付費則可能產生費用。示範時只用公開車站、模擬日期與自然語言查詢。不得輸入私人資訊、密碼或 API key。
- 本機示範，不要公開至網際網路；正式部署前應另做認證、流量限制及 HTTPS。
- 本階段屬於真正的 LLM 自然語言結構化解析 + SQL 查詢，並非向量資料庫 RAG，也沒有讓 LLM 直接生成 SQL。
- 已通過 10 項離線測試（模擬 Gemini 解析和 SQL 回應）。真實 Gemini、SQL Server 與完整 API 測試需於組員電腦完成。

## Windows 執行順序

1. 解壓縮增量套件，將 3 個檔案放到桌面 HSR_BACKEND\Backend（與 app.py、ai_app.py、.venv 同層）。
2. 在 Backend 資料夾網址列輸入 cmd，執行：

    ```cmd
    .venv\Scripts\python.exe llm_app.py --self-test
    ```

3. 到 https://aistudio.google.com/apikey 建立自己的金鑰。不要傳給別人、寫進程式、上傳 GitHub 或截圖。
4. 到原本開著 Flask 伺服器的 CMD 按 Ctrl+C。於同一 CMD 設定本次工作階段的環境變數（將範例文字替換成自己的金鑰，不要保留範例）：

    ```cmd
    set "GEMINI_API_KEY=你的金鑰"
    .venv\Scripts\python.exe llm_app.py
    ```

   預設 gemini-3.5-flash-lite。若帳戶無該模型權限，依 AI Studio 可用模型設定 `set "HSR_GEMINI_MODEL=可用的模型代碼"` 後重新啟動。不要為了測試而開啟付費，除非已了解費用並自行同意。
   可將 CMD 關閉或執行 `set "GEMINI_API_KEY="` 清除該 CMD 的環境變數；注意正在運行的 Flask 行程不會因此清除金鑰，須先停止。
5. 保持此 CMD 開啟，瀏覽 http://127.0.0.1:5000/api/health。
6. 第二個 Backend CMD 執行（會呼叫 Gemini 3 次）：

    ```cmd
    .venv\Scripts\python.exe test_llm_api.py
    ```

   預期 5 PASS。再執行原本 `test_api.py` 驗證 11 項既有功能（該測試建立並取消一筆模擬訂單）。

## 前端新增 API

- POST /api/ai/chat
- Content-Type: application/json
- Authorization: 不需要（本機公開班次查詢，不涉及會員資料）
- Request: 單一 message 字串，1–300 UTF-16 code units。
- 每次獨立解析，不保存聊天歷史。無法判斷時請使用者補足後重新送出完整句子。
- 既有 GET /api/ai/recommend 維持原契約，不需改前端既有功能。

### Request

```json
{"message":"台北到台中，我想搭最早的車"}
```

### Response（示意；實際班次由資料庫動態查詢）

```json
{
  "ok": true,
  "data": {
    "Model": "gemini-3.5-flash-lite",
    "Source": "SQL Server",
    "Status": "recommended",
    "Intent": "earliest",
    "Preference": "最早出發",
    "OriginStation": "台北",
    "DestinationStation": "台中",
    "ServiceDate": "2026-12-06",
    "AvailableDates": ["2026-12-06", "2026-12-07"],
    "Recommendation": {
      "TripID": 1, "TrainNumber": "0613", "ServiceDate": "2026-12-06",
      "OriginStationID": 2, "DestinationStationID": 7,
      "OriginStation": "台北", "DestinationStation": "台中",
      "DepartureTime": "2026-12-06T08:17:00", "ArrivalTime": "2026-12-06T09:30:00",
      "TravelMinutes": 73, "StandardPrice": "500.00", "BusinessPrice": "750.00",
      "AvailableStandardSeats": 548
    },
    "Candidates": [
      {
        "TripID": 1, "TrainNumber": "0613", "ServiceDate": "2026-12-06",
        "OriginStationID": 2, "DestinationStationID": 7,
        "OriginStation": "台北", "DestinationStation": "台中",
        "DepartureTime": "2026-12-06T08:17:00", "ArrivalTime": "2026-12-06T09:30:00",
        "TravelMinutes": 73, "StandardPrice": "500.00", "BusinessPrice": "750.00",
        "AvailableStandardSeats": 548
      }
    ],
    "Reply": "未指定日期，採用最早模擬日期 2026-12-06。2026-12-06 台北到台中，依最早出發推薦 0613 車次，08:17 出發、09:30 抵達，車程 73 分鐘，標準票價 NT$ 500.00，目前區間有 548 個可用標準座位。",
    "Notice": "本系統使用模擬時刻與票價；座位須於正式訂票時重新確認。LLM 不會代為訂票。"
  }
}
```

HTTP 200 的 Status：recommended（推薦成功）、clarify（補足資訊）、no_service（無班次或無標準空位）、help（使用方式）、unsupported（不支援的請求）。除 recommended 外 Recommendation 為 null、Candidates 為空陣列。未指定日期時採該區間最早模擬日期；指定無班次日期時不自動換日。

錯誤沿用原格式：
```json
{"ok":false,"error":"尚未設定 GEMINI_API_KEY","code":"LLM_NOT_CONFIGURED"}
```

| HTTP | Code | 含義 |
|---|---|---|
| 400 | BAD_REQUEST | 訊息格式不符或過長 |
| 503 | LLM_NOT_CONFIGURED / LLM_CONFIG | 金鑰缺少、模型不可用、權限或請求設定錯誤 |
| 429 | LLM_QUOTA / LLM_BUSY | 額度、速率或本機並行上限 |
| 503 | LLM_NETWORK | 連線、逾時 |
| 502 | LLM_UPSTREAM / LLM_BAD_RESPONSE | 上游服務錯誤、無法解析回應 |
| 500 | DATABASE_ERROR | SQL 查詢失敗 |

前端依原本 Vite proxy 呼叫相對路徑 /api/ai/chat。用 Reply 顯示文字（請使用純文字渲染），只有 recommended 才顯示選位按鈕，使用 Recommendation.TripID 與起迄站 ID 跳至原選位流程。不得把 API key 放在 VITE_ 環境變數或前端程式。處理 loading、逾時、429/503，避免重複送出。原訂票仍走原 API。

## 口試可以這樣解釋

使用者自然語言 → Gemini 結構化抽取 → Python 檢查合法站名、日期、列舉值 → 參數化 SQL 查詢班次與區間空位 → 依偏好排序 → 以資料庫結果組成回覆。LLM 做語意理解，SQL Server 提供可驗證事實，交易仍由原預存程序負責。
