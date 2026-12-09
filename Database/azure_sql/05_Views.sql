-- 高鐵訂票後端專題：05 View 檢視表（Azure SQL Database 專用版）
-- 前置：01、02、04。一次建立六個 View，並執行一致性驗證。可重複執行。

SET NOCOUNT ON;
IF DB_NAME() = N'master'
BEGIN
    RAISERROR(N'目前連線於 master 系統資料庫，請直接連線至您的 Azure SQL 目標資料庫後再執行。', 16, 1);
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

BEGIN TRY
    BEGIN TRANSACTION;

    -- View 01
    EXEC sys.sp_executesql N'CREATE OR ALTER VIEW dbo.vw_TripTimetable
AS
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

-- 驗證六個 View 建立與資料一致性
EXEC sys.sp_executesql N'
SELECT SCHEMA_NAME(schema_id) AS SchemaName, name AS ViewName
FROM sys.views
WHERE schema_id = SCHEMA_ID(N''dbo'') AND name IN (
    N''vw_TripTimetable'', N''vw_TripRoutes'', N''vw_TicketDetails'',
    N''vw_BookingSummary'', N''vw_ActiveTicketRanges'', N''vw_TripSalesSummary''
)
ORDER BY name;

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
