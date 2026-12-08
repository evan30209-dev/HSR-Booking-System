-- 高鐵訂票後端專題：05 View 檢視表
-- SQL Server / SSMS；先完成 01、02、04。
-- 一次建立六個 View，並執行測試 SELECT。可重複執行。
-- 不新增、不修改、不刪除八張資料表的任何資料。
-- 一般 View 儲存查詢定義，不是複製資料；查詢時讀取目前的資料。
-- View 本身不接受參數，以外部 SELECT 的 WHERE 篩選。
-- 排序由外部 SELECT 的 ORDER BY 決定。
-- CREATE OR ALTER 需要 SQL Server 2016 SP1 或更新版本。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;
IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，停止建立檢視表。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束外部交易，再建立檢視表。', 16, 1);
    RETURN;
END;

SET IMPLICIT_TRANSACTIONS OFF;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

-- 安裝交易：任何 View 建立失敗，就回復本次安裝。
-- CREATE OR ALTER VIEW 必須位於自己的批次，因此使用 sp_executesql。
-- 動態 SQL 字串中的單引號需寫成兩個，執行時還原為一個。
BEGIN TRY
    BEGIN TRANSACTION;

    -- View 01
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_TripTimetable
AS
-- 每一筆代表某班次的一個停靠站；保留原始 datetime2 欄位。
SELECT T.TripID, T.TrainID, T.TrainNumber, T.ServiceDate, T.TripStatus,
       R.TrainModel, P.StationID, S.StationName, P.StopOrder,
       P.ArrivalTime, P.DepartureTime
FROM dbo.Trips AS T
JOIN dbo.Trains AS R ON R.TrainID = T.TrainID
JOIN dbo.TripStops AS P ON P.TripID = T.TripID
JOIN dbo.Stations AS S ON S.StationID = P.StationID;';

    -- View 02
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_TripRoutes
AS
-- 同一張停靠站表 JOIN 兩次，找出所有合法起迄站組合。
-- 以 StopOrder 保證乘車方向；只列出 Scheduled 班次。
-- 模擬票價：與 04 訂票程序一致，非高鐵官方票價。
SELECT T.TripID, T.TrainID, T.TrainNumber, T.ServiceDate,
       A.StationID AS OriginStationID, O.StationName AS OriginStation,
       B.StationID AS DestinationStationID, D.StationName AS DestinationStation,
       A.StopOrder AS StartOrder, B.StopOrder AS EndOrder,
       A.DepartureTime, B.ArrivalTime,
       DATEDIFF(MINUTE, A.DepartureTime, B.ArrivalTime) AS TravelMinutes,
       CAST((B.StopOrder - A.StopOrder) * 100 AS DECIMAL(10,2)) AS StandardPrice,
       CAST((B.StopOrder - A.StopOrder) * 150 AS DECIMAL(10,2)) AS BusinessPrice
FROM dbo.Trips AS T
JOIN dbo.TripStops AS A ON A.TripID = T.TripID
JOIN dbo.TripStops AS B ON B.TripID = T.TripID AND A.StopOrder < B.StopOrder
JOIN dbo.Stations AS O ON O.StationID = A.StationID
JOIN dbo.Stations AS D ON D.StationID = B.StationID
WHERE T.TripStatus = ''Scheduled''
  AND A.DepartureTime IS NOT NULL AND B.ArrivalTime IS NOT NULL;';

    -- View 03
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_TicketDetails
AS
-- 每筆代表一張車票，包含取消歷史；不選取密碼雜湊或電話。
-- API 必須以已驗證的登入會員 UserID 篩選，不可直接公開整個 View。
SELECT B.BookingID, B.UserID, U.UserName, B.BookingDate, B.BookingStatus,
       K.TicketID, K.PassengerName, K.TripID, T.TrainNumber, T.ServiceDate,
       K.SeatID, S.CarNumber, S.SeatNumber, S.SeatClass,
       K.OriginStationID, O.StationName AS OriginStation,
       K.DestinationStationID, D.StationName AS DestinationStation,
       A.DepartureTime, Z.ArrivalTime,
       K.Price, K.TicketStatus
FROM dbo.Tickets AS K
JOIN dbo.Bookings AS B ON B.BookingID = K.BookingID
JOIN dbo.Users AS U ON U.UserID = B.UserID
JOIN dbo.Trips AS T ON T.TripID = K.TripID
JOIN dbo.Seats AS S ON S.SeatID = K.SeatID
JOIN dbo.Stations AS O ON O.StationID = K.OriginStationID
JOIN dbo.Stations AS D ON D.StationID = K.DestinationStationID
JOIN dbo.TripStops AS A ON A.TripID = K.TripID
    AND A.StationID = K.OriginStationID
JOIN dbo.TripStops AS Z ON Z.TripID = K.TripID
    AND Z.StationID = K.DestinationStationID;';

    -- View 04
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_BookingSummary
AS
-- 每筆代表一筆訂單；LEFT JOIN 保留沒有車票的訂單。
-- OriginalAmount 包含已取消車票的原始票面金額。
-- ConfirmedTicketAmount 只計已確認訂單中的有效票，並非實收款項。
SELECT B.BookingID, B.UserID, U.UserName, B.BookingDate, B.BookingStatus,
       COUNT(K.TicketID) AS TotalTickets,
       SUM(CASE WHEN K.TicketStatus = ''Active'' THEN 1 ELSE 0 END) AS ActiveTickets,
       SUM(CASE WHEN K.TicketStatus = ''Cancelled'' THEN 1 ELSE 0 END) AS CancelledTickets,
       COALESCE(SUM(K.Price), 0) AS OriginalAmount,
       COALESCE(SUM(CASE WHEN B.BookingStatus = ''Confirmed''
                         AND K.TicketStatus = ''Active''
                         THEN K.Price ELSE 0 END), 0) AS ConfirmedTicketAmount
FROM dbo.Bookings AS B
JOIN dbo.Users AS U ON U.UserID = B.UserID
LEFT JOIN dbo.Tickets AS K ON K.BookingID = B.BookingID
GROUP BY B.BookingID, B.UserID, U.UserName, B.BookingDate, B.BookingStatus;';

    -- View 05
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_ActiveTicketRanges
AS
-- 每張 Active 車票占用一個半開區間 [StartOrder, EndOrder)。
-- 只依 TicketStatus 判定占位，與 04 的衝突檢查邏輯一致。
-- 不含乘客姓名、會員資訊；取消的車票不再占位。
SELECT K.TicketID, K.TripID, K.SeatID,
       K.OriginStationID, K.DestinationStationID,
       A.StopOrder AS StartOrder, B.StopOrder AS EndOrder
FROM dbo.Tickets AS K
JOIN dbo.TripStops AS A ON A.TripID = K.TripID
    AND A.StationID = K.OriginStationID
JOIN dbo.TripStops AS B ON B.TripID = K.TripID
    AND B.StationID = K.DestinationStationID
WHERE K.TicketStatus = ''Active'';';

    -- View 06
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_TripSalesSummary
AS
-- 統計已確認訂單中的有效車票，保留零售票班次。
-- 票數可能大於實體座位數（同座可分區間販售），不是座位使用率。
WITH ValidTickets AS (
    SELECT K.TripID, K.TicketID, K.Price
    FROM dbo.Tickets AS K
    JOIN dbo.Bookings AS B ON B.BookingID = K.BookingID
    WHERE K.TicketStatus = ''Active'' AND B.BookingStatus = ''Confirmed''
)
SELECT T.TripID, T.TrainNumber, T.ServiceDate, T.TripStatus,
       COUNT(V.TicketID) AS ActiveTickets,
       COALESCE(SUM(V.Price), 0) AS TotalTicketAmount
FROM dbo.Trips AS T
LEFT JOIN ValidTickets AS V ON V.TripID = T.TripID
GROUP BY T.TripID, T.TrainNumber, T.ServiceDate, T.TripStatus;';

    COMMIT TRANSACTION;
    PRINT N'第五階段：六個 View 建立成功！';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- 以下測試放在獨立動態批次，確保新 View 已建立後才編譯查詢。
EXEC sys.sp_executesql N'
-- ============================================================
-- V01：確認六個 View 已建立（預期 6 筆）
-- ============================================================
SELECT SCHEMA_NAME(schema_id) AS SchemaName, name AS ViewName
FROM sys.views
WHERE schema_id = SCHEMA_ID(N''dbo'') AND name IN (
    N''vw_TripTimetable'', N''vw_TripRoutes'', N''vw_TicketDetails'',
    N''vw_BookingSummary'', N''vw_ActiveTicketRanges'', N''vw_TripSalesSummary''
)
ORDER BY name;

-- V02：各 View 筆數（04 測試若只執行一次，預期 72/396/7/6/3/6）
SELECT N''vw_TripTimetable'' AS ViewName, COUNT(*) AS TotalRows FROM dbo.vw_TripTimetable
UNION ALL SELECT N''vw_TripRoutes'', COUNT(*) FROM dbo.vw_TripRoutes
UNION ALL SELECT N''vw_TicketDetails'', COUNT(*) FROM dbo.vw_TicketDetails
UNION ALL SELECT N''vw_BookingSummary'', COUNT(*) FROM dbo.vw_BookingSummary
UNION ALL SELECT N''vw_ActiveTicketRanges'', COUNT(*) FROM dbo.vw_ActiveTicketRanges
UNION ALL SELECT N''vw_TripSalesSummary'', COUNT(*) FROM dbo.vw_TripSalesSummary;

-- 自動取得初始化的第一天 0613 班次及起迄站。
DECLARE @Date DATE, @TripID INT, @StartOrder INT, @EndOrder INT, @UserID INT;
SELECT @Date = MIN(ServiceDate) FROM dbo.Trips;
SELECT @TripID = TripID FROM dbo.Trips
WHERE TrainNumber = ''0613'' AND ServiceDate = @Date;
SELECT @UserID = UserID FROM dbo.Users WHERE Email = ''test@example.com'';

-- V03：0613 時刻表（預期 12 站）。
SELECT TrainNumber, ServiceDate, StopOrder, StationName,
       ArrivalTime, DepartureTime
FROM dbo.vw_TripTimetable
WHERE TripID = @TripID
ORDER BY StopOrder;

-- V04：第一天台北到台中（預期 0613、0809 兩班、標準 500 元）。
SELECT TrainNumber, OriginStation, DestinationStation, DepartureTime,
       ArrivalTime, TravelMinutes, StandardPrice, BusinessPrice
FROM dbo.vw_TripRoutes
WHERE ServiceDate = @Date AND OriginStation = N''台北''
  AND DestinationStation = N''台中''
ORDER BY DepartureTime;

-- V05：會員票券明細（以登入身分的 UserID 篩選）。
SELECT BookingID, TicketID, TrainNumber, OriginStation, DestinationStation,
       CarNumber, SeatNumber, Price, BookingStatus, TicketStatus
FROM dbo.vw_TicketDetails
WHERE UserID = @UserID
ORDER BY BookingDate DESC, BookingID, TicketID;

-- V06：全部訂單統計（供管理員/本機測試，不可對一般會員公開）。
SELECT BookingID, UserName, BookingStatus, TotalTickets, ActiveTickets,
       CancelledTickets, OriginalAmount, ConfirmedTicketAmount
FROM dbo.vw_BookingSummary
ORDER BY BookingID;

-- V07：有效占位區間（原始 3 張有效票，04 測試票已取消）。
SELECT TicketID, TripID, SeatID, StartOrder, EndOrder
FROM dbo.vw_ActiveTicketRanges
WHERE TripID = @TripID
ORDER BY SeatID, StartOrder;

-- V08：用 View 查詢可用座位（0613 台北到台中，預期 588 個）。
-- 不需把所有班次 x 區間 x 座位做成大型 View。
-- 真正下單時仍要用 04 預存程序在交易內重查並鎖定。
SELECT @StartOrder = StartOrder, @EndOrder = EndOrder
FROM dbo.vw_TripRoutes
WHERE TripID = @TripID AND OriginStation = N''台北''
  AND DestinationStation = N''台中'';

SELECT COUNT(*) AS TotalAvailable
FROM dbo.Trips AS T
JOIN dbo.Seats AS S ON S.TrainID = T.TrainID
WHERE T.TripID = @TripID AND T.TripStatus = ''Scheduled''
  AND @StartOrder < @EndOrder
  AND NOT EXISTS (
      SELECT 1 FROM dbo.vw_ActiveTicketRanges AS V
      WHERE V.TripID = T.TripID AND V.SeatID = S.SeatID
        AND V.StartOrder < @EndOrder AND V.EndOrder > @StartOrder
  );

-- V09：各班次有效票數及票款（第一天 0613：3 張、1500 元）。
SELECT TripID, TrainNumber, ServiceDate, ActiveTickets, TotalTicketAmount
FROM dbo.vw_TripSalesSummary
ORDER BY ActiveTickets DESC, ServiceDate, TrainNumber;

-- V10：與原始資料交叉驗證，避免 JOIN 造成重複或漏資料。
-- 這些檢查不依賴自動編號或 04 測試次數。
SELECT N''時刻表筆數'' AS TestName,
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_TripTimetable) =
              (SELECT COUNT(*) FROM dbo.TripStops) THEN ''PASS'' ELSE ''FAIL'' END AS Result
UNION ALL SELECT N''合法起迄站組合'',
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_TripRoutes) =
              (SELECT COUNT(*) FROM dbo.TripStops A
               JOIN dbo.TripStops B ON A.TripID = B.TripID AND A.StopOrder < B.StopOrder
               JOIN dbo.Trips T ON T.TripID = A.TripID
               WHERE T.TripStatus = ''Scheduled''
                 AND A.DepartureTime IS NOT NULL AND B.ArrivalTime IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM dbo.vw_TripRoutes WHERE StartOrder >= EndOrder)
         THEN ''PASS'' ELSE ''FAIL'' END
UNION ALL SELECT N''車票明細筆數'',
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_TicketDetails) =
              (SELECT COUNT(*) FROM dbo.Tickets) THEN ''PASS'' ELSE ''FAIL'' END
UNION ALL SELECT N''訂單統計筆數'',
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_BookingSummary) =
              (SELECT COUNT(*) FROM dbo.Bookings) THEN ''PASS'' ELSE ''FAIL'' END
UNION ALL SELECT N''有效占位筆數'',
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_ActiveTicketRanges) =
              (SELECT COUNT(*) FROM dbo.Tickets WHERE TicketStatus = ''Active'')
         THEN ''PASS'' ELSE ''FAIL'' END
UNION ALL SELECT N''班次票款統計'',
    CASE WHEN (SELECT COUNT(*) FROM dbo.vw_TripSalesSummary) =
              (SELECT COUNT(*) FROM dbo.Trips)
         AND (SELECT COALESCE(SUM(TotalTicketAmount),0) FROM dbo.vw_TripSalesSummary) =
             (SELECT COALESCE(SUM(K.Price),0) FROM dbo.Tickets K
              JOIN dbo.Bookings B ON B.BookingID = K.BookingID
              WHERE K.TicketStatus = ''Active'' AND B.BookingStatus = ''Confirmed'')
         AND (SELECT COALESCE(SUM(ActiveTickets),0) FROM dbo.vw_TripSalesSummary) =
             (SELECT COUNT(*) FROM dbo.Tickets K
              JOIN dbo.Bookings B ON B.BookingID = K.BookingID
              WHERE K.TicketStatus = ''Active'' AND B.BookingStatus = ''Confirmed'')
         THEN ''PASS'' ELSE ''FAIL'' END;
';
GO
