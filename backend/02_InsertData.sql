-- HSR 高鐵訂票後端專題：02 新增全部測試資料
-- 先執行 01_CreateDatabase.sql。本檔不會刪除任何資料。
-- 單次初始化：如果已有任何資料，只顯示數量，不重複新增。
-- 車次、時刻與票價為模擬資料。

USE HSR_Booking_Final;
GO

IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，已停止新增資料。', 16, 1);
    RETURN;
END;

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID(N'dbo.Users', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Stations', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Trains', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Trips', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Seats', N'U') IS NULL
   OR OBJECT_ID(N'dbo.TripStops', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Bookings', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Tickets', N'U') IS NULL
BEGIN
    RAISERROR(N'請先完成 01_CreateDatabase.sql。', 16, 1);
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 序列化初始化，避免兩個工作階段同時新增資料。
    DECLARE @LockResult INT;
    EXEC @LockResult = sys.sp_getapplock
        @Resource = 'HSR_SeedData_02',
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 10000;
    IF @LockResult < 0
        RAISERROR(N'無法取得初始化鎖定，請稍後再試。', 16, 1);

    IF EXISTS (SELECT 1 FROM dbo.Users)
       OR EXISTS (SELECT 1 FROM dbo.Stations)
       OR EXISTS (SELECT 1 FROM dbo.Trains)
       OR EXISTS (SELECT 1 FROM dbo.Trips)
       OR EXISTS (SELECT 1 FROM dbo.Seats)
       OR EXISTS (SELECT 1 FROM dbo.TripStops)
       OR EXISTS (SELECT 1 FROM dbo.Bookings)
       OR EXISTS (SELECT 1 FROM dbo.Tickets)
    BEGIN
        PRINT N'已有資料，跳過初始化以避免重複新增。請檢查下方數量。';
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users)
       AND NOT EXISTS (SELECT 1 FROM dbo.Stations)
       AND NOT EXISTS (SELECT 1 FROM dbo.Trains)
       AND NOT EXISTS (SELECT 1 FROM dbo.Trips)
       AND NOT EXISTS (SELECT 1 FROM dbo.Seats)
       AND NOT EXISTS (SELECT 1 FROM dbo.TripStops)
       AND NOT EXISTS (SELECT 1 FROM dbo.Bookings)
       AND NOT EXISTS (SELECT 1 FROM dbo.Tickets)
    BEGIN
        -- 1. 會員：已加鹽的 PBKDF2 密碼雜湊，可供未來 Flask 測試登入。
        -- 三位測試會員的示範密碼皆為 Demo1234!，僅供本機專題測試。
        INSERT INTO dbo.Users (UserName, Email, PasswordHash, Phone)
        VALUES
            (N'王小明', 'test@example.com', 'pbkdf2:sha256:600000$CNLKiJWuSLd72jOB$c756fddaf593cd85a2a09b64db4223b25766f435954ff1e9e9d7d77dd0382185', '0900000001'),
            (N'陳小華', 'demo2@example.com', 'pbkdf2:sha256:600000$h2HvjnWK7TAzE3wt$8b850423b8870eb8aa77d1366279f49b189448b852f99dd8f8b44475c797ad70', '0900000002'),
            (N'林小美', 'demo3@example.com', 'pbkdf2:sha256:600000$sFS8J9GvUY0p8vXc$4e33fa8e45540a342269907ff9a0c03b5d9ea099297e3866fac909b8b2f5ec9e', '0900000003');

        -- 2. 車站：明確記錄南下順序，不依賴自動編號的大小。
        DECLARE @Route TABLE (NorthOrder INT PRIMARY KEY, StationName NVARCHAR(50));
        INSERT INTO @Route VALUES
            (1,N'南港'),(2,N'台北'),(3,N'板橋'),(4,N'桃園'),
            (5,N'新竹'),(6,N'苗栗'),(7,N'台中'),(8,N'彰化'),
            (9,N'雲林'),(10,N'嘉義'),(11,N'台南'),(12,N'左營');

        INSERT INTO dbo.Stations (StationName)
        SELECT StationName FROM @Route;

        -- 3. 列車：取得實際自動編號，不假設一定從 1 開始。
        DECLARE @Train1 INT, @Train2 INT, @Train3 INT;
        INSERT INTO dbo.Trains (TrainModel) VALUES (N'700T');
        SET @Train1 = CONVERT(INT, SCOPE_IDENTITY());
        INSERT INTO dbo.Trains (TrainModel) VALUES (N'700T');
        SET @Train2 = CONVERT(INT, SCOPE_IDENTITY());
        INSERT INTO dbo.Trains (TrainModel) VALUES (N'700T');
        SET @Train3 = CONVERT(INT, SCOPE_IDENTITY());

        -- 4. 班次：明天與後天各三班。
        DECLARE @Day1 DATE = DATEADD(DAY, 1, CAST(SYSDATETIME() AS DATE));
        DECLARE @Day2 DATE = DATEADD(DAY, 1, @Day1);
        INSERT INTO dbo.Trips (TrainID, TrainNumber, ServiceDate, TripStatus)
        VALUES
            (@Train1, '0613', @Day1, 'Scheduled'),
            (@Train2, '0809', @Day1, 'Scheduled'),
            (@Train3, '0650', @Day1, 'Scheduled'),
            (@Train1, '0613', @Day2, 'Scheduled'),
            (@Train2, '0809', @Day2, 'Scheduled'),
            (@Train3, '0650', @Day2, 'Scheduled');

        -- 5. 座位：每輛 12 車、每車 10 排；6 車商務，其他標準。
        -- 590 座/輛，三輛共 1770 座。
        INSERT INTO dbo.Seats (TrainID, CarNumber, SeatNumber, SeatClass)
        SELECT T.TrainID, C.CarNo,
            CONCAT(R.RowNo, L.Letter),
            CASE WHEN C.CarNo = 6 THEN N'商務車廂' ELSE N'標準車廂' END
        FROM dbo.Trains AS T
        CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12)) AS C(CarNo)
        CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10)) AS R(RowNo)
        CROSS JOIN (VALUES ('A'),('B'),('C'),('D'),('E')) AS L(Letter)
        WHERE C.CarNo <> 6 OR L.Letter <> 'B';

        -- 6. 停靠站：6 班 x 12 站 = 72 筆。
        -- 0613 南下 08:00；0809 南下 10:30；0650 北上 14:00。
        -- 相鄰站抵達時間間隔 15 分鐘，中途停靠 2 分鐘。
        ;WITH Schedules AS (
            SELECT T.TripID, S.StationID,
                CASE WHEN T.TrainNumber = '0650'
                     THEN 13 - R.NorthOrder ELSE R.NorthOrder END AS StopOrder,
                DATEADD(MINUTE,
                    CASE T.TrainNumber WHEN '0613' THEN 480
                        WHEN '0809' THEN 630 WHEN '0650' THEN 840 END,
                    CAST(T.ServiceDate AS DATETIME2)) AS StartTime
            FROM dbo.Trips AS T
            CROSS JOIN @Route AS R
            JOIN dbo.Stations AS S ON S.StationName = R.StationName
        )
        INSERT INTO dbo.TripStops (TripID, StationID, StopOrder, ArrivalTime, DepartureTime)
        SELECT TripID, StationID, StopOrder,
            CASE WHEN StopOrder = 1 THEN NULL
                 ELSE DATEADD(MINUTE, (StopOrder - 1) * 15, StartTime) END,
            CASE WHEN StopOrder = 12 THEN NULL
                 WHEN StopOrder = 1 THEN StartTime
                 ELSE DATEADD(MINUTE, (StopOrder - 1) * 15 + 2, StartTime) END
        FROM Schedules;

        -- 7. 訂單：兩筆確認、一筆取消。
        DECLARE @User1 INT, @User2 INT, @User3 INT;
        SELECT @User1 = UserID FROM dbo.Users WHERE Email = 'test@example.com';
        SELECT @User2 = UserID FROM dbo.Users WHERE Email = 'demo2@example.com';
        SELECT @User3 = UserID FROM dbo.Users WHERE Email = 'demo3@example.com';

        DECLARE @Booking1 INT, @Booking2 INT, @Booking3 INT;
        INSERT INTO dbo.Bookings (UserID, BookingStatus) VALUES (@User1, 'Confirmed');
        SET @Booking1 = CONVERT(INT, SCOPE_IDENTITY());
        INSERT INTO dbo.Bookings (UserID, BookingStatus) VALUES (@User2, 'Confirmed');
        SET @Booking2 = CONVERT(INT, SCOPE_IDENTITY());
        INSERT INTO dbo.Bookings (UserID, BookingStatus) VALUES (@User3, 'Cancelled');
        SET @Booking3 = CONVERT(INT, SCOPE_IDENTITY());

        -- 8. 車票：同班次、同座位可在不重疊的區間共用。
        DECLARE @Trip INT, @SeatA INT, @SeatB INT;
        DECLARE @Taipei INT, @Taichung INT, @Zuoying INT, @Taoyuan INT;

        SELECT @Trip = TripID FROM dbo.Trips
        WHERE TrainNumber = '0613' AND ServiceDate = @Day1;
        SELECT @SeatA = SeatID FROM dbo.Seats
        WHERE TrainID = @Train1 AND CarNumber = 1 AND SeatNumber = '1A';
        SELECT @SeatB = SeatID FROM dbo.Seats
        WHERE TrainID = @Train1 AND CarNumber = 1 AND SeatNumber = '1B';

        SELECT @Taipei = StationID FROM dbo.Stations WHERE StationName = N'台北';
        SELECT @Taichung = StationID FROM dbo.Stations WHERE StationName = N'台中';
        SELECT @Zuoying = StationID FROM dbo.Stations WHERE StationName = N'左營';
        SELECT @Taoyuan = StationID FROM dbo.Stations WHERE StationName = N'桃園';

        -- 模擬標準票價：每個停靠區間 100 元。
        INSERT INTO dbo.Tickets
            (BookingID, TripID, SeatID, OriginStationID, DestinationStationID,
             PassengerName, Price, TicketStatus)
        VALUES
            (@Booking1, @Trip, @SeatA, @Taipei, @Taichung, N'王小明', 500.00, 'Active'),
            (@Booking1, @Trip, @SeatB, @Taipei, @Taichung, N'王小明同行者', 500.00, 'Active'),
            (@Booking2, @Trip, @SeatA, @Taichung, @Zuoying, N'陳小華', 500.00, 'Active'),
            (@Booking3, @Trip, @SeatA, @Taoyuan, @Taichung, N'林小美', 300.00, 'Cancelled');

        -- 首次新增後驗證筆數，有異常就回復本次交易。
        IF (SELECT COUNT(*) FROM dbo.Users) <> 3
           OR (SELECT COUNT(*) FROM dbo.Stations) <> 12
           OR (SELECT COUNT(*) FROM dbo.Trains) <> 3
           OR (SELECT COUNT(*) FROM dbo.Trips) <> 6
           OR (SELECT COUNT(*) FROM dbo.Seats) <> 1770
           OR (SELECT COUNT(*) FROM dbo.TripStops) <> 72
           OR (SELECT COUNT(*) FROM dbo.Bookings) <> 3
           OR (SELECT COUNT(*) FROM dbo.Tickets) <> 4
            RAISERROR(N'測試資料筆數異常，已停止初始化。', 16, 1);

        PRINT N'八張資料表的測試資料新增完成。';
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    DECLARE @ErrorMessage NVARCHAR(2048);
    SET @ErrorMessage = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @ErrorMessage);
    RETURN;
END CATCH;

-- 結果 1：各資料表的實際筆數。
SELECT N'Users' AS TableName, COUNT(*) AS TotalRows FROM dbo.Users
UNION ALL SELECT N'Stations', COUNT(*) FROM dbo.Stations
UNION ALL SELECT N'Trains', COUNT(*) FROM dbo.Trains
UNION ALL SELECT N'Trips', COUNT(*) FROM dbo.Trips
UNION ALL SELECT N'Seats', COUNT(*) FROM dbo.Seats
UNION ALL SELECT N'TripStops', COUNT(*) FROM dbo.TripStops
UNION ALL SELECT N'Bookings', COUNT(*) FROM dbo.Bookings
UNION ALL SELECT N'Tickets', COUNT(*) FROM dbo.Tickets;

-- 結果 2：每一班車的日期與停靠站數，方便之後查詢。
SELECT T.TripID, T.TrainNumber, T.ServiceDate, T.TripStatus,
       COUNT(S.StationID) AS TotalStops
FROM dbo.Trips AS T
LEFT JOIN dbo.TripStops AS S ON T.TripID = S.TripID
GROUP BY T.TripID, T.TrainNumber, T.ServiceDate, T.TripStatus
ORDER BY T.ServiceDate, T.TrainNumber;

-- 結果 3：已建立的車票明細。
SELECT B.BookingID, U.UserName, T.TrainNumber, T.ServiceDate,
       S.CarNumber, S.SeatNumber,
       O.StationName AS OriginStation, D.StationName AS DestinationStation,
       K.Price, B.BookingStatus, K.TicketStatus
FROM dbo.Tickets AS K
JOIN dbo.Bookings AS B ON B.BookingID = K.BookingID
JOIN dbo.Users AS U ON U.UserID = B.UserID
JOIN dbo.Trips AS T ON T.TripID = K.TripID
JOIN dbo.Seats AS S ON S.SeatID = K.SeatID
JOIN dbo.Stations AS O ON O.StationID = K.OriginStationID
JOIN dbo.Stations AS D ON D.StationID = K.DestinationStationID
ORDER BY B.BookingID, K.TicketID;
GO
