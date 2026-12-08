-- 第 04 階段功能測試：請先執行 04_BookingSystem.sql。
-- 在本機專題資料庫、沒有其他人同時修改資料時執行。
-- 正常完成會新增 3 筆訂單、3 張車票，全部取消並保留歷史。
-- 每次重跑都會新增測試歷史，不會修改原本的種子訂單。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;
IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，停止測試。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束外部交易。', 16, 1);
    RETURN;
END;

SET IMPLICIT_TRANSACTIONS OFF;

DECLARE @User1 INT, @User2 INT, @Trip INT, @Seat INT,
        @Taipei INT, @Taichung INT, @Zuoying INT, @Taoyuan INT;
DECLARE @BookingA INT, @BookingB INT, @BookingC INT, @Rejected INT,
        @TicketA INT, @TicketB INT, @TicketC INT, @Conflict BIT,
        @BeforeBookings INT, @BeforeTickets INT;

DECLARE @Results TABLE (
    TestNo INT PRIMARY KEY,
    TestName NVARCHAR(100),
    Result NVARCHAR(100)
);

SELECT @User1 = UserID FROM dbo.Users WHERE Email = 'test@example.com';
SELECT @User2 = UserID FROM dbo.Users WHERE Email = 'demo2@example.com';
SELECT TOP (1) @Trip = TripID FROM dbo.Trips
WHERE TrainNumber = '0613' AND TripStatus = 'Scheduled'
ORDER BY ServiceDate, TripID;
SELECT @Taipei = StationID FROM dbo.Stations WHERE StationName = N'台北';
SELECT @Taichung = StationID FROM dbo.Stations WHERE StationName = N'台中';
SELECT @Zuoying = StationID FROM dbo.Stations WHERE StationName = N'左營';
SELECT @Taoyuan = StationID FROM dbo.Stations WHERE StationName = N'桃園';

-- 優先使用 1 車 1C；若已有人訂票，選擇另一個全程空位。
SELECT TOP (1) @Seat = S.SeatID
FROM dbo.Seats S JOIN dbo.Trips T ON T.TrainID = S.TrainID
WHERE T.TripID = @Trip AND S.SeatClass = N'標準車廂'
  AND NOT EXISTS (
      SELECT 1 FROM dbo.Tickets K WHERE K.TripID = @Trip
      AND K.SeatID = S.SeatID AND K.TicketStatus = 'Active'
  )
ORDER BY CASE WHEN S.CarNumber = 1 AND S.SeatNumber = '1C' THEN 0 ELSE 1 END,
         S.CarNumber, S.SeatNumber;

IF @User1 IS NULL OR @User2 IS NULL OR @Trip IS NULL OR @Seat IS NULL
    OR @Taipei IS NULL OR @Taichung IS NULL OR @Zuoying IS NULL OR @Taoyuan IS NULL
BEGIN
    RAISERROR(N'缺少測試資料或可用座位，停止測試。', 16, 1);
    RETURN;
END;

SELECT T.TrainNumber, T.ServiceDate, S.CarNumber, S.SeatNumber
FROM dbo.Trips T JOIN dbo.Seats S ON S.TrainID = T.TrainID
WHERE T.TripID = @Trip AND S.SeatID = @Seat;

SELECT @BeforeBookings = COUNT(*) FROM dbo.Bookings;
SELECT @BeforeTickets = COUNT(*) FROM dbo.Tickets;

BEGIN TRY
    -- T01：訂台北 -> 台中，成功新增訂單與車票。
    EXEC dbo.usp_CreateBooking
        @UserID = @User1, @TripID = @Trip, @SeatID = @Seat,
        @OriginStationID = @Taipei, @DestinationStationID = @Taichung,
        @PassengerName = N'04測試A', @BookingID = @BookingA OUTPUT,
        @TicketID = @TicketA OUTPUT;
    IF @BookingA IS NULL OR @TicketA IS NULL OR NOT EXISTS (
        SELECT 1 FROM dbo.Bookings B JOIN dbo.Tickets K ON K.BookingID = B.BookingID
        WHERE B.BookingID = @BookingA AND K.TicketID = @TicketA
          AND B.BookingStatus = 'Confirmed' AND K.TicketStatus = 'Active'
          AND K.Price = 500
    )
        THROW 51901, N'T01 訂票結果不正確。', 1;
    INSERT INTO @Results VALUES (1, N'正常訂票：台北到台中', N'PASS');

    -- T02：相同座位，桃園 -> 左營，與現有訂單重疊。
    EXEC dbo.usp_CheckSeatConflict @Trip, @Seat, @Taoyuan, @Zuoying,
        @Conflict OUTPUT;
    IF @Conflict IS NULL OR @Conflict <> 1
        THROW 51902, N'T02 衝突檢查不正確。', 1;

    BEGIN TRY
        EXEC dbo.usp_CreateBooking
            @UserID = @User2, @TripID = @Trip, @SeatID = @Seat,
            @OriginStationID = @Taoyuan, @DestinationStationID = @Zuoying,
            @PassengerName = N'04測試重疊', @BookingID = @Rejected OUTPUT;
        THROW 51903, N'T02 應拒絕重疊訂票，卻訂票成功。', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() <> 51007
            THROW;
        INSERT INTO @Results VALUES (2, N'重疊區間拒絕訂票', N'PASS：攔截 51007');
    END CATCH;

    -- T03：失敗交易不得留下新訂單或車票。
    IF @@TRANCOUNT <> 0
        THROW 51904, N'T03 尚有未結束交易。', 1;
    IF (SELECT COUNT(*) FROM dbo.Bookings) <> @BeforeBookings + 1
        OR (SELECT COUNT(*) FROM dbo.Tickets) <> @BeforeTickets + 1
        THROW 51905, N'T03 訂票失敗後筆數異常。', 1;
    INSERT INTO @Results VALUES (3, N'失敗交易沒有新增資料', N'PASS');

    -- T04：同一座位，台中 -> 左營，端點相接可以再訂。
    EXEC dbo.usp_CreateBooking
        @UserID = @User2, @TripID = @Trip, @SeatID = @Seat,
        @OriginStationID = @Taichung, @DestinationStationID = @Zuoying,
        @PassengerName = N'04測試B', @BookingID = @BookingB OUTPUT,
        @TicketID = @TicketB OUTPUT;
    IF @BookingB IS NULL OR @TicketB IS NULL OR NOT EXISTS (
        SELECT 1 FROM dbo.Tickets WHERE TicketID = @TicketB
        AND SeatID = @Seat AND TicketStatus = 'Active'
    )
        THROW 51906, N'T04 不重疊訂票結果不正確。', 1;
    INSERT INTO @Results VALUES (4, N'不重疊區間共用同座', N'PASS');

    -- T05：第二位會員不可取消第一位會員的訂單。
    BEGIN TRY
        EXEC dbo.usp_CancelBooking @UserID = @User2, @BookingID = @BookingA;
        THROW 51907, N'T05 不應允許取消別人的訂單。', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() <> 51008
            THROW;
    END CATCH;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Bookings WHERE BookingID = @BookingA
        AND BookingStatus = 'Confirmed'
    )
        THROW 51908, N'T05 訂單狀態異常。', 1;
    INSERT INTO @Results VALUES (5, N'拒絕取消其他會員訂單', N'PASS：攔截 51008');

    -- T06：本人取消，原訂單與票券保留但狀態改為 Cancelled。
    EXEC dbo.usp_CancelBooking @UserID = @User1, @BookingID = @BookingA;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Bookings B JOIN dbo.Tickets K ON K.BookingID = B.BookingID
        WHERE B.BookingID = @BookingA AND K.TicketID = @TicketA
          AND B.BookingStatus = 'Cancelled' AND K.TicketStatus = 'Cancelled'
    )
        THROW 51909, N'T06 取消狀態不正確。', 1;
    INSERT INTO @Results VALUES (6, N'本人取消訂單及車票', N'PASS');

    -- T07：取消後，可將原本的台北 -> 台中座位重新出售。
    EXEC dbo.usp_CheckSeatConflict @Trip, @Seat, @Taipei, @Taichung,
        @Conflict OUTPUT;
    IF @Conflict IS NULL OR @Conflict <> 0
        THROW 51910, N'T07 取消後座位沒有釋放。', 1;
    EXEC dbo.usp_CreateBooking
        @UserID = @User1, @TripID = @Trip, @SeatID = @Seat,
        @OriginStationID = @Taipei, @DestinationStationID = @Taichung,
        @PassengerName = N'04測試C', @BookingID = @BookingC OUTPUT,
        @TicketID = @TicketC OUTPUT;
    IF @BookingC IS NULL OR @TicketC IS NULL
        THROW 51911, N'T07 重新訂票失敗。', 1;
    INSERT INTO @Results VALUES (7, N'取消後重新訂票', N'PASS');

    -- 測試結束：取消 B/C，不影響實際空位；保留歷史作為報告證據。
    EXEC dbo.usp_CancelBooking @UserID = @User2, @BookingID = @BookingB;
    EXEC dbo.usp_CancelBooking @UserID = @User1, @BookingID = @BookingC;
    IF EXISTS (
        SELECT 1 FROM dbo.Tickets
        WHERE BookingID IN (@BookingA, @BookingB, @BookingC)
          AND TicketStatus = 'Active'
    ) OR (SELECT COUNT(*) FROM dbo.Bookings
          WHERE BookingID IN (@BookingA, @BookingB, @BookingC)
            AND BookingStatus = 'Cancelled') <> 3
        THROW 51912, N'T08 測試清理不完整。', 1;
    INSERT INTO @Results VALUES (8, N'測試結束：全部測試票取消', N'PASS');

    SELECT TestNo, TestName, Result FROM @Results ORDER BY TestNo;
    SELECT B.BookingID, B.BookingStatus, K.TicketID, K.TicketStatus,
           K.PassengerName, K.Price, K.SeatID
    FROM dbo.Bookings B JOIN dbo.Tickets K ON K.BookingID = B.BookingID
    WHERE B.BookingID IN (@BookingA, @BookingB, @BookingC)
    ORDER BY B.BookingID;
    PRINT N'8 項功能測試全部通過！原始訂單未修改。';
END TRY
BEGIN CATCH
    -- 若測試意外失敗，盡量取消本次已成功建立的測試訂單。
    -- 不會取消原始訂單；清理失敗時顯示錯誤供人工確認。
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    DECLARE @OriginalError NVARCHAR(2048) = ERROR_MESSAGE();
    BEGIN TRY
        IF @BookingA IS NOT NULL EXEC dbo.usp_CancelBooking @User1, @BookingA;
        IF @BookingB IS NOT NULL EXEC dbo.usp_CancelBooking @User2, @BookingB;
        IF @BookingC IS NOT NULL EXEC dbo.usp_CancelBooking @User1, @BookingC;
        IF @Rejected IS NOT NULL EXEC dbo.usp_CancelBooking @User2, @Rejected;
    END TRY
    BEGIN CATCH
        PRINT N'測試清理失敗：' + ERROR_MESSAGE();
    END CATCH;
    SELECT TestNo, TestName, Result FROM @Results ORDER BY TestNo;
    SELECT @BookingA AS TestBookingA, @BookingB AS TestBookingB,
           @BookingC AS TestBookingC, @Rejected AS UnexpectedBooking;
    RAISERROR(N'測試未完成：%s', 16, 1, @OriginalError);
END CATCH;
GO
