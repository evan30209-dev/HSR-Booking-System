-- 高鐵訂票後端專題：03 進階 SQL 查詢（12 項）
-- 先完成 01_CreateDatabase.sql、02_InsertData.sql。
-- 本檔只查詢資料，不修改任何資料表或資料。
-- 在 SSMS 開啟整份檔案，按 F5。結果依 Q01 至 Q12 排列。

USE HSR_Booking_Final;
GO

IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，停止查詢。', 16, 1);
    RETURN;
END;
SET NOCOUNT ON;

-- 共用測試參數：自動找第一天，避免寫死日期或自動編號。
DECLARE @ServiceDate DATE;
SELECT @ServiceDate = MIN(ServiceDate) FROM dbo.Trips;

DECLARE @TrainNumber VARCHAR(10) = '0613';
DECLARE @OriginName NVARCHAR(50) = N'台北';
DECLARE @DestinationName NVARCHAR(50) = N'台中';
DECLARE @Email VARCHAR(100) = 'test@example.com';

-- 如需查詢其他日期，取消下行註解並填入存在的日期。
-- SET @ServiceDate = '2026-12-07';

DECLARE @TripID INT, @OriginID INT, @DestinationID INT;
DECLARE @StartOrder INT, @EndOrder INT;

SELECT @TripID = TripID FROM dbo.Trips
WHERE TrainNumber = @TrainNumber AND ServiceDate = @ServiceDate;
SELECT @OriginID = StationID FROM dbo.Stations WHERE StationName = @OriginName;
SELECT @DestinationID = StationID FROM dbo.Stations WHERE StationName = @DestinationName;
SELECT @StartOrder = StopOrder FROM dbo.TripStops
WHERE TripID = @TripID AND StationID = @OriginID;
SELECT @EndOrder = StopOrder FROM dbo.TripStops
WHERE TripID = @TripID AND StationID = @DestinationID;

-- ============================================================
-- Q01 全部班次：SELECT、JOIN
-- ============================================================
PRINT N'Q01 全部班次';
SELECT T.TripID, T.TrainNumber, T.ServiceDate, T.TripStatus,
       T.TrainID, R.TrainModel
FROM dbo.Trips AS T
JOIN dbo.Trains AS R ON R.TrainID = T.TrainID
ORDER BY T.ServiceDate, T.TrainNumber;

-- ============================================================
-- Q02 指定車次的完整時刻表：JOIN、ORDER BY
-- ============================================================
PRINT N'Q02 完整時刻表';
SELECT T.TrainNumber, T.ServiceDate, P.StopOrder, S.StationName,
       CONVERT(CHAR(5), P.ArrivalTime, 108) AS ArrivalTime,
       CONVERT(CHAR(5), P.DepartureTime, 108) AS DepartureTime
FROM dbo.TripStops AS P
JOIN dbo.Trips AS T ON T.TripID = P.TripID
JOIN dbo.Stations AS S ON S.StationID = P.StationID
WHERE P.TripID = @TripID
ORDER BY P.StopOrder;

-- ============================================================
-- Q03 指定日期、起訖站查詢：同一張 TripStops JOIN 兩次
-- 出發站的停靠順序必須小於抵達站，避免查出反方向。
-- ============================================================
PRINT N'Q03 起訖站班次查詢';
SELECT T.TripID, T.TrainNumber, T.ServiceDate,
       O.StationName AS OriginStation, D.StationName AS DestinationStation,
       CONVERT(CHAR(5), A.DepartureTime, 108) AS DepartureTime,
       CONVERT(CHAR(5), B.ArrivalTime, 108) AS ArrivalTime,
       DATEDIFF(MINUTE, A.DepartureTime, B.ArrivalTime) AS TravelMinutes
FROM dbo.Trips AS T
JOIN dbo.TripStops AS A ON A.TripID = T.TripID
JOIN dbo.TripStops AS B ON B.TripID = T.TripID
JOIN dbo.Stations AS O ON O.StationID = A.StationID
JOIN dbo.Stations AS D ON D.StationID = B.StationID
WHERE T.ServiceDate = @ServiceDate AND T.TripStatus = 'Scheduled'
  AND A.StationID = @OriginID AND B.StationID = @DestinationID
  AND A.StopOrder < B.StopOrder
  AND A.DepartureTime IS NOT NULL AND B.ArrivalTime IS NOT NULL
ORDER BY A.DepartureTime;

-- ============================================================
-- Q04 各列車、各艙等座位數：GROUP BY、COUNT
-- ============================================================
PRINT N'Q04 座位數量統計';
SELECT T.TrainID, T.TrainModel, S.SeatClass, COUNT(*) AS SeatCount
FROM dbo.Trains AS T
JOIN dbo.Seats AS S ON S.TrainID = T.TrainID
GROUP BY T.TrainID, T.TrainModel, S.SeatClass
ORDER BY T.TrainID, S.SeatClass;

-- ============================================================
-- Q05 取得可訂空位：CTE、NOT EXISTS、COUNT OVER
-- 半開區間 [起點, 終點)：舊起點 < 新終點 且 舊終點 > 新起點
-- 只排除有效車票；只查詢該班次實體列車的座位。
-- 展示前 20 個空位；TotalAvailable 為全部可用空位數。
-- ============================================================
PRINT N'Q05 指定區間可用座位';
;WITH AvailableSeats AS (
    SELECT S.SeatID, S.CarNumber, S.SeatNumber, S.SeatClass
    FROM dbo.Trips AS T
    JOIN dbo.Seats AS S ON S.TrainID = T.TrainID
    WHERE T.TripID = @TripID AND T.TripStatus = 'Scheduled'
      AND @StartOrder < @EndOrder
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.Tickets AS K
          JOIN dbo.TripStops AS A ON A.TripID = K.TripID
              AND A.StationID = K.OriginStationID
          JOIN dbo.TripStops AS B ON B.TripID = K.TripID
              AND B.StationID = K.DestinationStationID
          WHERE K.TripID = T.TripID AND K.SeatID = S.SeatID
            AND K.TicketStatus = 'Active'
            AND A.StopOrder < @EndOrder AND B.StopOrder > @StartOrder
      )
)
SELECT TOP (20) SeatID, CarNumber, SeatNumber, SeatClass,
       COUNT(*) OVER () AS TotalAvailable
FROM AvailableSeats
ORDER BY CarNumber, LEN(SeatNumber), SeatNumber, SeatID;

-- ============================================================
-- Q06 座位衝突測試：EXISTS、CASE
-- 四組固定測試，使用第一天 0613 的模擬車票。
-- ============================================================
PRINT N'Q06 座位區間衝突測試';
SELECT C.TestNo, C.SeatNo, C.OriginName, C.DestinationName,
       CASE WHEN EXISTS (
           SELECT 1
           FROM dbo.Tickets AS K
           JOIN dbo.TripStops AS A ON A.TripID = K.TripID
               AND A.StationID = K.OriginStationID
           JOIN dbo.TripStops AS B ON B.TripID = K.TripID
               AND B.StationID = K.DestinationStationID
           WHERE K.TripID = T.TripID AND K.SeatID = S.SeatID
             AND K.TicketStatus = 'Active'
             AND A.StopOrder < NewEnd.StopOrder
             AND B.StopOrder > NewStart.StopOrder
       ) THEN N'不可訂：區間重疊' ELSE N'可以訂：區間不重疊' END AS Result
FROM (VALUES
    (1, '1A', N'台北', N'台中'),
    (2, '1B', N'台中', N'左營'),
    (3, '1A', N'桃園', N'左營'),
    (4, '1C', N'台北', N'台中')
) AS C(TestNo, SeatNo, OriginName, DestinationName)
JOIN dbo.Trips AS T ON T.TrainNumber = '0613'
    AND T.ServiceDate = (SELECT MIN(ServiceDate) FROM dbo.Trips)
    AND T.TripStatus = 'Scheduled'
JOIN dbo.Seats AS S ON S.TrainID = T.TrainID
    AND S.CarNumber = 1 AND S.SeatNumber = C.SeatNo
JOIN dbo.Stations AS O ON O.StationName = C.OriginName
JOIN dbo.Stations AS D ON D.StationName = C.DestinationName
JOIN dbo.TripStops AS NewStart ON NewStart.TripID = T.TripID
    AND NewStart.StationID = O.StationID
JOIN dbo.TripStops AS NewEnd ON NewEnd.TripID = T.TripID
    AND NewEnd.StationID = D.StationID
WHERE NewStart.StopOrder < NewEnd.StopOrder
ORDER BY C.TestNo;

-- ============================================================
-- Q07 會員訂單明細：串接六張資料表（Stations 使用兩次）
-- 查詢指定會員，包含取消紀錄，不顯示密碼雜湊。
-- ============================================================
PRINT N'Q07 會員訂單明細';
SELECT B.BookingID, U.UserName, B.BookingDate, B.BookingStatus,
       K.TicketID, K.PassengerName, T.TrainNumber, T.ServiceDate,
       S.CarNumber, S.SeatNumber, O.StationName AS OriginStation,
       D.StationName AS DestinationStation, K.Price, K.TicketStatus
FROM dbo.Users AS U
JOIN dbo.Bookings AS B ON B.UserID = U.UserID
JOIN dbo.Tickets AS K ON K.BookingID = B.BookingID
JOIN dbo.Trips AS T ON T.TripID = K.TripID
JOIN dbo.Seats AS S ON S.SeatID = K.SeatID
JOIN dbo.Stations AS O ON O.StationID = K.OriginStationID
JOIN dbo.Stations AS D ON D.StationID = K.DestinationStationID
WHERE U.Email = @Email
ORDER BY B.BookingDate DESC, B.BookingID, K.TicketID;

-- ============================================================
-- Q08 各班次票數與票款：LEFT JOIN、GROUP BY、SUM
-- 包含零售票班次，不計取消票；是有效票面金額，非支付系統營收。
-- ============================================================
PRINT N'Q08 班次票款統計';
;WITH ValidTickets AS (
    SELECT K.TripID, K.TicketID, K.Price
    FROM dbo.Tickets AS K
    JOIN dbo.Bookings AS B ON B.BookingID = K.BookingID
    WHERE K.TicketStatus = 'Active' AND B.BookingStatus = 'Confirmed'
)
SELECT T.TripID, T.TrainNumber, T.ServiceDate,
       COUNT(V.TicketID) AS ActiveTickets,
       COALESCE(SUM(V.Price), 0) AS TotalTicketAmount
FROM dbo.Trips AS T
LEFT JOIN ValidTickets AS V ON V.TripID = T.TripID
GROUP BY T.TripID, T.TrainNumber, T.ServiceDate
ORDER BY ActiveTickets DESC, T.ServiceDate, T.TrainNumber;

-- ============================================================
-- Q09 熱門班次：HAVING（群組聚合後的篩選）
-- 專題示範門檻：至少兩張有效車票。
-- ============================================================
PRINT N'Q09 熱門班次';
SELECT T.TripID, T.TrainNumber, T.ServiceDate,
       COUNT(K.TicketID) AS ActiveTickets
FROM dbo.Trips AS T
JOIN dbo.Tickets AS K ON K.TripID = T.TripID
JOIN dbo.Bookings AS B ON B.BookingID = K.BookingID
WHERE K.TicketStatus = 'Active' AND B.BookingStatus = 'Confirmed'
GROUP BY T.TripID, T.TrainNumber, T.ServiceDate
HAVING COUNT(K.TicketID) >= 2
ORDER BY ActiveTickets DESC, T.ServiceDate, T.TrainNumber;

-- ============================================================
-- Q10 高於平均票款的訂單：CTE、子查詢、AVG
-- 一筆訂單可能有多張車票，先算訂單總額，再算平均。
-- ============================================================
PRINT N'Q10 高於平均金額的訂單';
;WITH BookingTotals AS (
    SELECT B.BookingID, B.UserID, SUM(K.Price) AS OrderAmount
    FROM dbo.Bookings AS B
    JOIN dbo.Tickets AS K ON K.BookingID = B.BookingID
    WHERE B.BookingStatus = 'Confirmed' AND K.TicketStatus = 'Active'
    GROUP BY B.BookingID, B.UserID
)
SELECT V.BookingID, U.UserName, V.OrderAmount,
       CAST((SELECT AVG(OrderAmount) FROM BookingTotals) AS DECIMAL(12,2))
           AS AverageOrderAmount
FROM BookingTotals AS V
JOIN dbo.Users AS U ON U.UserID = V.UserID
WHERE V.OrderAmount > (SELECT AVG(OrderAmount) FROM BookingTotals)
ORDER BY V.OrderAmount DESC, V.BookingID;

-- ============================================================
-- Q11 各相鄰停靠區間的座位使用率：LEAD、CTE、COUNT DISTINCT
-- 按停靠順序找下一站；同一座位在同區間只計一次。
-- ============================================================
PRINT N'Q11 各區間座位使用率';
;WITH TripSegments AS (
    SELECT P.TripID, P.StationID AS OriginStationID,
           P.StopOrder AS StartOrder,
           LEAD(P.StationID) OVER (PARTITION BY P.TripID ORDER BY P.StopOrder)
                AS DestinationStationID,
           LEAD(P.StopOrder) OVER (PARTITION BY P.TripID ORDER BY P.StopOrder)
                AS EndOrder
    FROM dbo.TripStops AS P
    WHERE P.TripID = @TripID
),
ActiveRanges AS (
    SELECT K.TripID, K.SeatID, A.StopOrder AS StartOrder, B.StopOrder AS EndOrder
    FROM dbo.Tickets AS K
    JOIN dbo.TripStops AS A ON A.TripID = K.TripID AND A.StationID = K.OriginStationID
    JOIN dbo.TripStops AS B ON B.TripID = K.TripID AND B.StationID = K.DestinationStationID
    WHERE K.TicketStatus = 'Active'
),
SeatCapacity AS (
    SELECT TrainID, COUNT(*) AS TotalSeats FROM dbo.Seats GROUP BY TrainID
)
SELECT G.StartOrder, O.StationName AS OriginStation, D.StationName AS DestinationStation,
       COUNT(DISTINCT K.SeatID) AS OccupiedSeats,
       C.TotalSeats,
       CAST(100.0 * COUNT(DISTINCT K.SeatID) / NULLIF(C.TotalSeats, 0)
            AS DECIMAL(6,2)) AS OccupancyPercent
FROM TripSegments AS G
JOIN dbo.Trips AS T ON T.TripID = G.TripID
JOIN SeatCapacity AS C ON C.TrainID = T.TrainID
JOIN dbo.Stations AS O ON O.StationID = G.OriginStationID
JOIN dbo.Stations AS D ON D.StationID = G.DestinationStationID
LEFT JOIN ActiveRanges AS K ON K.TripID = G.TripID
    AND K.StartOrder < G.EndOrder AND K.EndOrder > G.StartOrder
WHERE G.EndOrder IS NOT NULL
GROUP BY G.StartOrder, O.StationName, D.StationName, C.TotalSeats
ORDER BY G.StartOrder;

-- ============================================================
-- Q12 資料完整性稽核：UNION ALL、Self Join、NOT EXISTS
-- 所有檢查預期都是 0；此查詢不修正或刪除資料。
-- ============================================================
PRINT N'Q12 資料完整性稽核';
;WITH TicketRanges AS (
    SELECT K.TicketID, K.TripID, K.SeatID, K.TicketStatus,
           A.StopOrder AS StartOrder, B.StopOrder AS EndOrder
    FROM dbo.Tickets AS K
    JOIN dbo.TripStops AS A ON A.TripID = K.TripID AND A.StationID = K.OriginStationID
    JOIN dbo.TripStops AS B ON B.TripID = K.TripID AND B.StationID = K.DestinationStationID
)
SELECT N'車票座位不屬於該班次列車' AS CheckItem, COUNT(*) AS ErrorCount
FROM dbo.Tickets AS K
JOIN dbo.Trips AS T ON T.TripID = K.TripID
JOIN dbo.Seats AS S ON S.SeatID = K.SeatID
WHERE T.TrainID <> S.TrainID
UNION ALL
SELECT N'起訖停靠順序錯誤', COUNT(*) FROM TicketRanges
WHERE StartOrder >= EndOrder
UNION ALL
SELECT N'有效車票重疊（衝突組數）', COUNT(*)
FROM TicketRanges AS A
JOIN TicketRanges AS B ON A.TripID = B.TripID AND A.SeatID = B.SeatID
    AND A.TicketID < B.TicketID
    AND A.StartOrder < B.EndOrder AND A.EndOrder > B.StartOrder
WHERE A.TicketStatus = 'Active' AND B.TicketStatus = 'Active'
UNION ALL
SELECT N'已取消訂單仍有有效車票', COUNT(*)
FROM dbo.Bookings AS B JOIN dbo.Tickets AS K ON K.BookingID = B.BookingID
WHERE B.BookingStatus = 'Cancelled' AND K.TicketStatus = 'Active'
UNION ALL
SELECT N'已確認訂單無有效車票', COUNT(*)
FROM dbo.Bookings AS B
WHERE B.BookingStatus = 'Confirmed'
  AND NOT EXISTS (SELECT 1 FROM dbo.Tickets AS K
                  WHERE K.BookingID = B.BookingID AND K.TicketStatus = 'Active');

GO
