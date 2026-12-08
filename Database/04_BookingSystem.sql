-- 高鐵訂票後端專題：04 核心訂票系統
-- 前置：01_CreateDatabase.sql、02_InsertData.sql。
-- 安裝三個預存程序，不新增或刪除任何會員、訂單、車票。
-- 可重複執行。需 SQL Server 2016 SP1 以上（CREATE OR ALTER）。
-- 安裝完畢後，另開 04_TestBookingSystem.sql 進行功能測試。
-- 本地課堂模擬：單次訂票一張票、未串接支付、未設真實售票期限。
-- UserID 必須由未來後端已驗證的登入身分取得。
-- 所有訂票/取消寫入必須經由本程序；應用程式鎖不會阻止直接 INSERT。
-- 使用全資料庫共用一把應用程式鎖，簡單可靠但吞吐量較低。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;

IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，停止安裝。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束外部交易，再執行安裝。', 16, 1);
    RETURN;
END;

SET IMPLICIT_TRANSACTIONS OFF;
SET XACT_ABORT ON;

-- 預存程序定義一併部署；任一失敗即回復這次安裝。
-- sp_executesql 讓每個 CREATE OR ALTER 成為獨立批次，
-- 並讓上方資料庫檢查可真正阻止後續安裝。
BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_executesql N'CREATE OR ALTER PROCEDURE dbo.usp_CheckSeatConflict
    @TripID INT,
    @SeatID INT,
    @OriginStationID INT,
    @DestinationStationID INT,
    @HasConflict BIT OUTPUT,
    @ShowResult BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET @HasConflict = NULL;

    DECLARE @StartOrder INT, @EndOrder INT;

    -- 確認座位屬於此班次使用的實體列車。
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Trips T
        JOIN dbo.Seats S ON S.TrainID = T.TrainID
        WHERE T.TripID = @TripID AND S.SeatID = @SeatID
    )
        THROW 51001, N''班次不存在，或座位不屬於此班次。'', 1;

    -- 使用班次停靠順序，而非 StationID 大小，北上南下都適用。
    SELECT @StartOrder = StopOrder FROM dbo.TripStops
    WHERE TripID = @TripID AND StationID = @OriginStationID;
    SELECT @EndOrder = StopOrder FROM dbo.TripStops
    WHERE TripID = @TripID AND StationID = @DestinationStationID;

    IF @StartOrder IS NULL OR @EndOrder IS NULL OR @StartOrder >= @EndOrder
        THROW 51002, N''起迄站不合法、未停靠或方向錯誤。'', 1;

    -- 只比較相同班次、相同座位且仍有效的車票。
    -- 乘車區間視為 [起站, 迄站)，在同一站交接不算重疊。
    SET @HasConflict = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.Tickets K
        JOIN dbo.TripStops O ON O.TripID = K.TripID
            AND O.StationID = K.OriginStationID
        JOIN dbo.TripStops D ON D.TripID = K.TripID
            AND D.StationID = K.DestinationStationID
        WHERE K.TripID = @TripID AND K.SeatID = @SeatID
          AND K.TicketStatus = ''Active''
          AND O.StopOrder < @EndOrder
          AND D.StopOrder > @StartOrder
    ) THEN 1 ELSE 0 END;

    IF @ShowResult = 1
        SELECT @TripID AS TripID, @SeatID AS SeatID,
               @HasConflict AS HasConflict,
               CASE WHEN @HasConflict = 1 THEN N''區間衝突''
                    ELSE N''區間無衝突'' END AS Result;
END;';

    EXEC sys.sp_executesql N'CREATE OR ALTER PROCEDURE dbo.usp_CreateBooking
    @UserID INT,
    @TripID INT,
    @SeatID INT,
    @OriginStationID INT,
    @DestinationStationID INT,
    @PassengerName NVARCHAR(50),
    @BookingID INT = NULL OUTPUT,
    @TicketID INT = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @BookingID = NULL;
    SET @TicketID = NULL;
    -- 本程序管理自己的交易，不接受外部尚未提交的交易。
    IF @@TRANCOUNT <> 0
    BEGIN
        RAISERROR(N''請先結束外部交易，再呼叫訂票程序。'', 16, 1);
        RETURN;
    END;

    SET IMPLICIT_TRANSACTIONS OFF;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
    BEGIN TRY
        BEGIN TRANSACTION;

        -- 訂票與取消使用同一個排他應用程式鎖。
        -- 鎖定持續到 COMMIT/ROLLBACK，避免同時檢查皆有空位。
        DECLARE @LockResult INT;
        EXEC @LockResult = sys.sp_getapplock
            @Resource = N''HSR_Booking_Write'',
            @LockMode = ''Exclusive'',
            @LockOwner = ''Transaction'',
            @LockTimeout = 10000,
            @DbPrincipal = ''public'';
        IF @LockResult < 0
            THROW 51003, N''目前訂票繁忙，請稍後重試。'', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE UserID = @UserID)
            THROW 51004, N''會員不存在。'', 1;
        IF @PassengerName IS NULL OR LEN(LTRIM(RTRIM(@PassengerName))) = 0
            THROW 51005, N''乘客姓名不可空白。'', 1;
        IF NOT EXISTS (
            SELECT 1 FROM dbo.Trips
            WHERE TripID = @TripID AND TripStatus = ''Scheduled''
        )
            THROW 51006, N''班次不存在或已停止售票。'', 1;

        -- 重新在交易與鎖定中執行衝突檢查，不採信前端查詢結果。
        DECLARE @Conflict BIT;
        EXEC dbo.usp_CheckSeatConflict
            @TripID = @TripID, @SeatID = @SeatID,
            @OriginStationID = @OriginStationID,
            @DestinationStationID = @DestinationStationID,
            @HasConflict = @Conflict OUTPUT, @ShowResult = 0;
        IF @Conflict = 1
            THROW 51007, N''訂票失敗：座位乘車區間重疊。'', 1;

        -- 後端算價：沿用 02 模擬票價，標準每區間 100 元、
        -- 商務每區間 150 元（專題假設，非台灣高鐵官方票價）。
        DECLARE @StartOrder INT, @EndOrder INT,
                @SeatClass NVARCHAR(20), @Price DECIMAL(10,2);
        SELECT @StartOrder = StopOrder FROM dbo.TripStops
        WHERE TripID = @TripID AND StationID = @OriginStationID;
        SELECT @EndOrder = StopOrder FROM dbo.TripStops
        WHERE TripID = @TripID AND StationID = @DestinationStationID;
        SELECT @SeatClass = SeatClass FROM dbo.Seats WHERE SeatID = @SeatID;
        SET @Price = (@EndOrder - @StartOrder) *
                     CASE WHEN @SeatClass = N''商務車廂'' THEN 150 ELSE 100 END;

        -- 一次操作建立一筆訂單、一張車票。
        INSERT INTO dbo.Bookings (UserID, BookingStatus)
        VALUES (@UserID, ''Confirmed'');
        SET @BookingID = CONVERT(INT, SCOPE_IDENTITY());

        INSERT INTO dbo.Tickets
            (BookingID, TripID, SeatID, OriginStationID, DestinationStationID,
             PassengerName, Price, TicketStatus)
        VALUES
            (@BookingID, @TripID, @SeatID, @OriginStationID,
             @DestinationStationID, LTRIM(RTRIM(@PassengerName)), @Price, ''Active'');
        SET @TicketID = CONVERT(INT, SCOPE_IDENTITY());

        -- 訂單與車票都成功才提交，並釋放交易鎖。
        COMMIT TRANSACTION;

        SELECT @BookingID AS BookingID, @TicketID AS TicketID,
               @Price AS Price, ''Confirmed'' AS BookingStatus,
               N''訂票成功'' AS Result;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        SET @BookingID = NULL;
        SET @TicketID = NULL;
        THROW; -- 保留原始錯誤編號與訊息。
    END CATCH;
END;';

    EXEC sys.sp_executesql N'CREATE OR ALTER PROCEDURE dbo.usp_CancelBooking
    @UserID INT,
    @BookingID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @@TRANCOUNT <> 0
    BEGIN
        RAISERROR(N''請先結束外部交易，再呼叫取消訂票程序。'', 16, 1);
        RETURN;
    END;
    SET IMPLICIT_TRANSACTIONS OFF;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL READ COMMITTED;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- 與訂票程序共用同一把鎖，避免取消與訂票交錯。
        DECLARE @LockResult INT;
        EXEC @LockResult = sys.sp_getapplock
            @Resource = N''HSR_Booking_Write'',
            @LockMode = ''Exclusive'',
            @LockOwner = ''Transaction'',
            @LockTimeout = 10000,
            @DbPrincipal = ''public'';
        IF @LockResult < 0
            THROW 51003, N''目前訂票繁忙，請稍後重試。'', 1;

        DECLARE @Status VARCHAR(20);
        SELECT @Status = BookingStatus FROM dbo.Bookings
        WHERE BookingID = @BookingID AND UserID = @UserID;
        IF @Status IS NULL
            THROW 51008, N''訂單不存在或不屬於此會員。'', 1;

        DECLARE @CancelledTickets INT = 0;
        -- 已取消訂單再次呼叫時結果仍為已取消，不重複更新。
        IF @Status <> ''Cancelled''
        BEGIN
            UPDATE dbo.Tickets SET TicketStatus = ''Cancelled''
            WHERE BookingID = @BookingID AND TicketStatus = ''Active'';
            SET @CancelledTickets = @@ROWCOUNT;

            UPDATE dbo.Bookings SET BookingStatus = ''Cancelled''
            WHERE BookingID = @BookingID;
        END;

        -- 不 DELETE，保留訂單與車票歷史；取消的座位可重新販售。
        COMMIT TRANSACTION;
        SELECT @BookingID AS BookingID, ''Cancelled'' AS BookingStatus,
               @CancelledTickets AS CancelledTickets,
               N''訂單已取消'' AS Result;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;';

    COMMIT TRANSACTION;
    PRINT N'第四階段：三個預存程序建立成功！';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT SCHEMA_NAME(schema_id) AS SchemaName, name AS ProcedureName
FROM sys.procedures
WHERE schema_id = SCHEMA_ID(N'dbo')
  AND name IN (N'usp_CheckSeatConflict', N'usp_CreateBooking', N'usp_CancelBooking')
ORDER BY name;
GO
