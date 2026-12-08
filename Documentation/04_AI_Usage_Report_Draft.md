# 高鐵線上訂票模擬系統｜AI 使用揭露報告草稿（AI Usage Disclosure）

> **文件用途**：供書面報告組員放入報告末段「AI 使用說明／揭露專節」或獨立附錄，符合課程對誠實揭露生成式 AI 協作範圍與人工實作驗證責任之規範。

---

## 一、AI 協作原則聲明

本專題於開發與文件整理過程中，適度運用大型語言模型（包含 Claude Sonnet 5.5、Google Gemini 系列模型）輔助前端元件排版、樣板程式碼草擬及測試腳本整理；惟**資料庫正規化結構決策、區間座位衝突演算法驗證、本機 SQL Server Express 部署、前後端真實環境串接、API 金鑰安全管控、16 項端到端測試及 SSMS 稽核與效能實測**，均由專題團隊成員親自執行、逐行審查並實機驗證通過。

---

## 二、AI 使用揭露對照表（依教授規定格式：項目 ／ AI 使用情況）

| 專題開發與交付項目 | AI 使用情況（誠實區分 AI 輔助初稿與團隊人工完成內容） |
|---|---|
| **1. 專題題目規劃與業務規則定義** | **團隊人工主導完成**。由組員訂定高鐵 12 站模擬時刻、12 節車廂配置（第 6 車商務車廂 2+2 無 B 座、標準車廂 3+2，單車 590 席）、同座位不重疊區間分段售票規則及取消保留歷史之軟刪除策略。 |
| **2. 資料庫正規化與 9 張表 Schema 設計** | **人工設計結構，AI 輔助檢查約束語法**。組員確立 `Users`、`Stations`、`Trains`、`Trips`、`Seats`、`TripStops`、`Bookings`、`Tickets`、`BookingAuditLog` 共 9 表之 PK/FK 與複合外鍵關聯；使用 AI 輔助核對 T-SQL `CHECK` 約束與防重複執行保護語法，並由組員於 SSMS 親自建表驗證。 |
| **3. 預存程序、排他鎖與稽核 Trigger** | **AI 輔助 T-SQL 初稿，人工調校交易隔離與測試**。針對 `usp_CheckSeatConflict`、`usp_CreateBooking`、`usp_CancelBooking` 與 `trg_Bookings_Audit`，利用 AI 輔助整理 `TRY...CATCH` 與 `sp_getapplock` 語法結構；由組員親自設定自訂錯誤碼（`51001`–`51008`）、`SAVE TRANSACTION` 回滾驗證，並於 SSMS 實測確認無死結與多餘結果集干擾。 |
| **4. 檢視表（Views）與 10 萬筆索引壓測** | **AI 輔助生成暫存壓測資料腳本，人工執行效能分析**。6 個檢視表與 3 個非叢集覆蓋索引依系統實際查詢條件設計；使用 AI 輔助撰寫 `06_Indexes.sql` 中 `10^5`（100,000 筆）交叉組合暫存表生成語法，再由組員於本機 SSMS 開啟 `STATISTICS IO / TIME` 親自執行並擷取 Heap 與 Index Seek 之 Logical Reads 實測數據。 |
| **5. Python Flask 後端與雙模式 AI 模組** | **AI 輔助程式骨架，人工完成資料庫對接與防幻覺把關**。AI 協助草擬 Flask 路由封裝、字元 n-gram 餘弦相似度計算與 `urllib` 呼叫 Gemini REST API 格式；組員親自設定 `pyodbc` + ODBC Driver 18 連線、Token 時效驗證、Gemini `responseSchema` 白名單檢核與參數化 SQL 事實驗證，並於本機 CMD 管控 `GEMINI_API_KEY` 環境變數。 |
| **6. React + TypeScript + Tailwind 前端介面** | **AI 高度輔助 UI 骨架與 Mock 層，人工審核規格與實測修正**。使用 AI 依 `09_API_Handbook.md` 與 `12_LLM_API.md` 產出 TypeScript 型別、高擬真假資料層、7 大路由頁面與 RWD 排版初稿（詳見 `frontend/docs/AI_Usage_Log.md` 共 4 回合紀錄）；組員逐輪實測並要求修正起迄站互換自動重查、錯誤狀態碼徽章、車次日期顯示及手機版表格橫向捲動等細節。 |
| **7. 前後端真實串接、16 項驗證與並發實測** | **100% 團隊人工於本機實機完成**。包含：將前端 `.env` 切換為 `VITE_USE_MOCK=false` 經 Vite Proxy 串接本機 Flask 與 SQL Server Express、執行 `test_api.py`（11 項）與 `test_llm_api.py`（5 項）共 16 項端到端驗證、於瀏覽器實測分段訂票與 `409 SQL_51007` 搶位衝突攔截、至 SSMS 查詢 `BookingAuditLog` 驗證稽核紀錄及錄製系統 Demo 影片。 |
| **8. 期末書面報告、ER 圖與簡報製作** | **AI 輔助整理規格摘要初稿，人工撰寫定稿與排版檢查**。使用 AI 協助彙整程式碼中之資料字典與 SQL 清單，最終由報告組員依教授規定之 IEEE/ACM 兩欄格式重新編修內文、繪製 9 表 ER Diagram、嵌入本機真實測試截圖，並以 LibreOffice Writer 匯出檢查 `.odt`（ODF 格式）排版無誤。 |

---

## 三、組員人工審核與品質把關機制

1. **零幻覺核對**：所有寫入報告之資料表名稱、欄位型態、API 路徑與錯誤代碼，均與 `01_SQL_Scripts/` 及前後端原始碼逐一比對一致。
2. **資安與機密防護**：團隊建立嚴格 `.gitignore` 與匯出掃描機制，確保任何 API 金鑰（`GEMINI_API_KEY`）、本機 `.env` 設定檔與虛擬環境均未寫入程式碼或提交至版本庫。
3. **可重現性驗證**：所有 SQL 腳本（`01`～`11`）與 Python 測試程式（`check_database.py`、`test_api.py`、`test_llm_api.py`）皆支援在乾淨 Windows + SQL Server Express 環境中按步驟重現驗證結果。
