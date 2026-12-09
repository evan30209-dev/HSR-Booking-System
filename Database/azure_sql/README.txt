Azure SQL Database 初始化執行順序（於 SSMS 直接連線至目標資料庫後依序執行）：

1. 01_CreateDatabase.sql
2. 02_InsertData.sql
3. 04_BookingSystem.sql
4. 05_Views.sql
5. 06_Indexes.sql
6. 10_SQL_Requirements.sql
7. 11_BookingAudit.sql

說明：
- 所有腳本均已移除 CREATE DATABASE、USE master、USE HSR_Booking_Final 與固定資料庫名稱檢查。
- 連線時請務必在 SSMS「連線至伺服器 -> 選項 -> 連線至資料庫」直接輸入您於 Azure Portal 建立的資料庫名稱（勿連至 master）。
