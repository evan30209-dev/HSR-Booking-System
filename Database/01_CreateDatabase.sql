-- 高鐵線上訂票系統：第 01 階段（相容修正版）
-- 只建立 HSR_Booking_Final，不刪除或修改舊資料庫。

USE master;
GO
IF DB_ID(N'HSR_Booking_Final') IS NULL
BEGIN
    EXEC(N'CREATE DATABASE [HSR_Booking_Final]');
END;
GO
USE HSR_Booking_Final;
GO

-- 若切換失敗，停止本批次。
IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，已停止建表。', 16, 1);
    RETURN;
END;

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @TableCount INT;
SELECT @TableCount = COUNT(*)
FROM sys.tables WHERE is_ms_shipped = 0;

-- 若有舊的建表結果，先確認八張表是否都存在。
IF @TableCount > 0
BEGIN
    IF @TableCount <> 8
       OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Stations', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Trains', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Trips', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Seats', N'U') IS NULL
       OR OBJECT_ID(N'dbo.TripStops', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Bookings', N'U') IS NULL
       OR OBJECT_ID(N'dbo.Tickets', N'U') IS NULL
    BEGIN
        RAISERROR(N'資料庫已有其他或不完整的資料表，已停止，請先檢查。', 16, 1);
        RETURN;
    END;

    PRINT N'八張資料表已存在，未重複建表。';
    SELECT DB_NAME() AS DatabaseName, @TableCount AS TotalTables;
    SELECT SCHEMA_NAME(schema_id) AS SchemaName, name AS TableName
    FROM sys.tables WHERE is_ms_shipped = 0 ORDER BY name;
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Users：會員
    CREATE TABLE dbo.Users (
        UserID INT IDENTITY(1,1) NOT NULL,
        UserName NVARCHAR(50) NOT NULL,
        Email VARCHAR(100) NOT NULL,
        PasswordHash VARCHAR(255) NOT NULL,
        Phone VARCHAR(20) NULL,
        CONSTRAINT PK_Users PRIMARY KEY (UserID),
        CONSTRAINT UQ_Users_Email UNIQUE (Email)
    );

    -- 2. Stations：車站
    CREATE TABLE dbo.Stations (
        StationID INT IDENTITY(1,1) NOT NULL,
        StationName NVARCHAR(50) NOT NULL,
        CONSTRAINT PK_Stations PRIMARY KEY (StationID),
        CONSTRAINT UQ_Stations_Name UNIQUE (StationName)
    );

    -- 3. Trains：實體列車
    CREATE TABLE dbo.Trains (
        TrainID INT IDENTITY(1,1) NOT NULL,
        TrainModel NVARCHAR(50) NOT NULL,
        CONSTRAINT PK_Trains PRIMARY KEY (TrainID)
    );

    -- 4. Trips：每日行駛班次
    CREATE TABLE dbo.Trips (
        TripID INT IDENTITY(1,1) NOT NULL,
        TrainID INT NOT NULL,
        TrainNumber VARCHAR(10) NOT NULL,
        ServiceDate DATE NOT NULL,
        TripStatus VARCHAR(20) NOT NULL
            CONSTRAINT DF_Trips_Status DEFAULT ('Scheduled'),
        CONSTRAINT PK_Trips PRIMARY KEY (TripID),
        CONSTRAINT FK_Trips_Trains FOREIGN KEY (TrainID)
            REFERENCES dbo.Trains(TrainID),
        CONSTRAINT UQ_Trips_Number_Date UNIQUE (TrainNumber, ServiceDate),
        CONSTRAINT CK_Trips_Status CHECK
            (TripStatus IN ('Scheduled', 'Cancelled', 'Completed'))
    );

    -- 5. Seats：實體列車的座位
    CREATE TABLE dbo.Seats (
        SeatID INT IDENTITY(1,1) NOT NULL,
        TrainID INT NOT NULL,
        CarNumber INT NOT NULL,
        SeatNumber VARCHAR(10) NOT NULL,
        SeatClass NVARCHAR(20) NOT NULL,
        CONSTRAINT PK_Seats PRIMARY KEY (SeatID),
        CONSTRAINT FK_Seats_Trains FOREIGN KEY (TrainID)
            REFERENCES dbo.Trains(TrainID),
        CONSTRAINT UQ_Seats_Train_Car_Number UNIQUE
            (TrainID, CarNumber, SeatNumber),
        CONSTRAINT CK_Seats_Car CHECK (CarNumber BETWEEN 1 AND 12),
        CONSTRAINT CK_Seats_Class CHECK
            (SeatClass IN (N'標準車廂', N'商務車廂'))
    );

    -- 6. TripStops：班次的停靠站與時間
    CREATE TABLE dbo.TripStops (
        TripID INT NOT NULL,
        StationID INT NOT NULL,
        StopOrder INT NOT NULL,
        ArrivalTime DATETIME2 NULL,
        DepartureTime DATETIME2 NULL,
        CONSTRAINT PK_TripStops PRIMARY KEY (TripID, StationID),
        CONSTRAINT FK_TripStops_Trips FOREIGN KEY (TripID)
            REFERENCES dbo.Trips(TripID),
        CONSTRAINT FK_TripStops_Stations FOREIGN KEY (StationID)
            REFERENCES dbo.Stations(StationID),
        CONSTRAINT UQ_TripStops_Order UNIQUE (TripID, StopOrder),
        CONSTRAINT CK_TripStops_Order CHECK (StopOrder > 0),
        CONSTRAINT CK_TripStops_Times CHECK (
            (ArrivalTime IS NOT NULL OR DepartureTime IS NOT NULL)
            AND (ArrivalTime IS NULL OR DepartureTime IS NULL
                 OR ArrivalTime <= DepartureTime)
        )
    );

    -- 7. Bookings：訂單
    CREATE TABLE dbo.Bookings (
        BookingID INT IDENTITY(1,1) NOT NULL,
        UserID INT NOT NULL,
        BookingDate DATETIME2 NOT NULL
            CONSTRAINT DF_Bookings_Date DEFAULT (SYSDATETIME()),
        BookingStatus VARCHAR(20) NOT NULL
            CONSTRAINT DF_Bookings_Status DEFAULT ('Pending'),
        CONSTRAINT PK_Bookings PRIMARY KEY (BookingID),
        CONSTRAINT FK_Bookings_Users FOREIGN KEY (UserID)
            REFERENCES dbo.Users(UserID),
        CONSTRAINT CK_Bookings_Status CHECK
            (BookingStatus IN ('Pending', 'Confirmed', 'Cancelled'))
    );

    -- 8. Tickets：每位乘客的車票
    CREATE TABLE dbo.Tickets (
        TicketID INT IDENTITY(1,1) NOT NULL,
        BookingID INT NOT NULL,
        TripID INT NOT NULL,
        SeatID INT NOT NULL,
        OriginStationID INT NOT NULL,
        DestinationStationID INT NOT NULL,
        PassengerName NVARCHAR(50) NOT NULL,
        Price DECIMAL(10,2) NOT NULL,
        TicketStatus VARCHAR(20) NOT NULL
            CONSTRAINT DF_Tickets_Status DEFAULT ('Active'),
        CONSTRAINT PK_Tickets PRIMARY KEY (TicketID),
        CONSTRAINT FK_Tickets_Bookings FOREIGN KEY (BookingID)
            REFERENCES dbo.Bookings(BookingID),
        CONSTRAINT FK_Tickets_Trips FOREIGN KEY (TripID)
            REFERENCES dbo.Trips(TripID),
        CONSTRAINT FK_Tickets_Seats FOREIGN KEY (SeatID)
            REFERENCES dbo.Seats(SeatID),
        CONSTRAINT FK_Tickets_OriginStop FOREIGN KEY (TripID, OriginStationID)
            REFERENCES dbo.TripStops(TripID, StationID),
        CONSTRAINT FK_Tickets_DestinationStop FOREIGN KEY
            (TripID, DestinationStationID)
            REFERENCES dbo.TripStops(TripID, StationID),
        CONSTRAINT CK_Tickets_DifferentStations CHECK
            (OriginStationID <> DestinationStationID),
        CONSTRAINT CK_Tickets_Price CHECK (Price >= 0),
        CONSTRAINT CK_Tickets_Status CHECK
            (TicketStatus IN ('Active', 'Cancelled'))
    );

    -- 索引：支援會員訂單查詢與座位衝突檢查。
    CREATE INDEX IX_Bookings_UserID ON dbo.Bookings(UserID);
    CREATE INDEX IX_Tickets_BookingID ON dbo.Tickets(BookingID);
    CREATE INDEX IX_Tickets_Trip_Seat_Status
        ON dbo.Tickets(TripID, SeatID, TicketStatus)
        INCLUDE (OriginStationID, DestinationStationID);

    COMMIT TRANSACTION;
    PRINT N'八張資料表建立成功！';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    DECLARE @ErrorMessage NVARCHAR(2048);
    SET @ErrorMessage = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @ErrorMessage);
    RETURN;
END CATCH;

-- 驗證資料庫名稱及資料表總數
SELECT DB_NAME() AS DatabaseName, COUNT(*) AS TotalTables
FROM sys.tables WHERE is_ms_shipped = 0;

SELECT SCHEMA_NAME(schema_id) AS SchemaName, name AS TableName
FROM sys.tables WHERE is_ms_shipped = 0 ORDER BY name;
GO
