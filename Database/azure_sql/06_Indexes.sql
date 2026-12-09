-- 高鐵訂票後端專題：06 Index 索引與效能最佳化（Azure SQL Database 專用版）
-- 前置：01~05。建立三個非叢集覆蓋索引，並以 100,000 筆暫存資料比較 Heap 與 Index。可重複執行。

SET NOCOUNT ON;
IF DB_NAME() = N'master'
BEGIN
    RAISERROR(N'目前連線於 master 系統資料庫，請直接連線至您的 Azure SQL 目標資料庫後再執行。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束外部交易，再執行索引腳本。', 16, 1);
    RETURN;
END;

SET IMPLICIT_TRANSACTIONS OFF;
SET XACT_ABORT ON;

DECLARE @Targets TABLE (TableName SYSNAME, IndexName SYSNAME);
INSERT INTO @Targets VALUES
    (N'Trips', N'IX_Trips_ServiceDate_Status_Number'),
    (N'TripStops', N'IX_TripStops_Station_Trip'),
    (N'Bookings', N'IX_Bookings_User_Date');

DECLARE @Date DATE, @UserID INT, @OriginID INT, @DestinationID INT;
SELECT @Date = MIN(ServiceDate) FROM dbo.Trips;
SELECT @UserID = UserID FROM dbo.Users WHERE Email = 'test@example.com';
SELECT @OriginID = StationID FROM dbo.Stations WHERE StationName = N'台北';
SELECT @DestinationID = StationID FROM dbo.Stations WHERE StationName = N'台中';
IF @Date IS NULL OR @UserID IS NULL OR @OriginID IS NULL OR @DestinationID IS NULL
BEGIN
    RAISERROR(N'缺少初始化測試資料，請確認 02 已完成。', 16, 1);
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Trips')
          AND name = N'IX_Trips_ServiceDate_Status_Number'
    )
        CREATE NONCLUSTERED INDEX IX_Trips_ServiceDate_Status_Number
        ON dbo.Trips (ServiceDate, TripStatus, TrainNumber)
        INCLUDE (TrainID);

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.TripStops')
          AND name = N'IX_TripStops_Station_Trip'
    )
        CREATE NONCLUSTERED INDEX IX_TripStops_Station_Trip
        ON dbo.TripStops (StationID, TripID)
        INCLUDE (StopOrder, ArrivalTime, DepartureTime);

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Bookings')
          AND name = N'IX_Bookings_User_Date'
    )
        CREATE NONCLUSTERED INDEX IX_Bookings_User_Date
        ON dbo.Bookings (UserID, BookingDate DESC, BookingID DESC)
        INCLUDE (BookingStatus);

    COMMIT TRANSACTION;
    PRINT N'三個非叢集覆蓋索引已完成建立（已存在者跳過）。';

    -- 驗證三個索引均已建立且啟用
    SELECT A.TableName + N' 索引' AS TestName,
           CASE WHEN EXISTS (
               SELECT 1 FROM sys.indexes I
               WHERE I.object_id = OBJECT_ID(N'dbo.' + A.TableName)
                 AND I.name = A.IndexName AND I.type = 2
                 AND I.is_disabled = 0 AND I.is_hypothetical = 0
           ) THEN 'PASS' ELSE 'FAIL' END AS Result
    FROM @Targets A;

    SELECT A.TableName, I.name AS IndexName, C.name AS ColumnName,
           IC.key_ordinal AS KeyOrder,
           CASE WHEN IC.is_included_column = 1 THEN 'INCLUDE'
                WHEN IC.is_descending_key = 1 THEN 'DESC' ELSE 'ASC' END AS ColumnRole
    FROM @Targets A
    JOIN sys.indexes I ON I.object_id = OBJECT_ID(N'dbo.' + A.TableName)
        AND I.name = A.IndexName
    JOIN sys.index_columns IC ON IC.object_id = I.object_id AND IC.index_id = I.index_id
    JOIN sys.columns C ON C.object_id = IC.object_id AND C.column_id = IC.column_id
    ORDER BY A.TableName, I.name, IC.is_included_column, IC.key_ordinal, IC.index_column_id;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
