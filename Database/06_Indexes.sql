-- 高鐵訂票後端專題：06 Index 索引與效能最佳化
-- SQL Server / SSMS；先完成 01~05。
-- 保留原本所有索引，只新增三個索引，不更改正式資料。
-- 首次執行：比較新增索引前後的真實專題查詢。
-- 每次執行：使用 100,000 筆暫存模擬資料比較 Heap 與 Index。
-- 暫存表只存在本次連線，測試結束自動刪除。
-- 請在本機測試時執行，不要同時執行其他會修改資料的腳本。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;
IF DB_NAME() <> N'HSR_Booking_Final'
BEGIN
    RAISERROR(N'資料庫切換失敗，停止執行。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束外部交易，再執行索引腳本。', 16, 1);
    RETURN;
END;

SET IMPLICIT_TRANSACTIONS OFF;
SET XACT_ABORT ON;

-- 檢查先前已建立的索引；首次執行三個新索引應都不存在。
DECLARE @Targets TABLE (TableName SYSNAME, IndexName SYSNAME);
INSERT INTO @Targets VALUES
    (N'Trips', N'IX_Trips_ServiceDate_Status_Number'),
    (N'TripStops', N'IX_TripStops_Station_Trip'),
    (N'Bookings', N'IX_Bookings_User_Date');

DECLARE @Existing INT;
SELECT @Existing = COUNT(*)
FROM @Targets AS A
JOIN sys.indexes AS I ON I.object_id = OBJECT_ID(N'dbo.' + A.TableName)
    AND I.name = A.IndexName;

SELECT OBJECT_NAME(I.object_id) AS TableName, I.name AS IndexName,
       I.type_desc AS IndexType, I.is_primary_key AS IsPrimaryKey,
       I.is_unique AS IsUnique
FROM sys.indexes AS I
JOIN sys.tables AS T ON T.object_id = I.object_id
WHERE SCHEMA_NAME(T.schema_id) = N'dbo' AND I.index_id > 0
ORDER BY TableName, IndexName;

IF @Existing > 0
    PRINT N'注意：部分或全部 06 索引已存在；A/C 不是完整的首次安裝前後比較。D/E 暫存實驗仍可重新比較。';

-- 不寫死 ID 或日期，使用 02 的第一天與測試會員。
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

-- 將同一份查詢定義在變數內，確保前後兩次條件與欄位完全相同。
-- OPTION (RECOMPILE) 讓最佳化器依目前索引重新產生執行計畫。
-- 不清除 SQL Server 全域快取，也不強制使用新索引。
DECLARE @Query NVARCHAR(MAX) = N'
    -- Q1：指定日期、起迄站、預定班次（預期 2 筆）。
    SELECT TripID, TrainNumber, DepartureTime, ArrivalTime
    FROM dbo.vw_TripRoutes
    WHERE ServiceDate = @Date AND OriginStationID = @OriginID
      AND DestinationStationID = @DestinationID
    ORDER BY DepartureTime
    OPTION (RECOMPILE);

    -- Q2：指定會員的訂單歷史。
    SELECT BookingID, UserID, BookingDate, BookingStatus
    FROM dbo.Bookings
    WHERE UserID = @UserID
    ORDER BY BookingDate DESC, BookingID DESC
    OPTION (RECOMPILE);
';

BEGIN TRY
    -- A：新增 06 索引前，以原本的索引設計執行查詢。
    PRINT N'========== A：專題查詢 / 新增索引前 ==========';

    SET STATISTICS IO ON;
    SET STATISTICS TIME ON;
    EXEC sys.sp_executesql @Query,
        N'@Date DATE, @OriginID INT, @DestinationID INT, @UserID INT',
        @Date=@Date, @OriginID=@OriginID, @DestinationID=@DestinationID, @UserID=@UserID;
    SET STATISTICS IO OFF;
    SET STATISTICS TIME OFF;

    -- B：安裝三個非叢集索引（Nonclustered Index）。
    -- 如果已存在同名索引，就跳過，避免重複建置。
    BEGIN TRANSACTION;

    -- 索引 1：日期在最前面，適合指定日期、狀態搜尋。
    -- 原唯一索引以 TrainNumber 開頭，服務不同查詢需求。
    -- INCLUDE 保留 JOIN 需要的 TrainID；TripID 是原叢集主鍵。
    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Trips')
          AND name = N'IX_Trips_ServiceDate_Status_Number'
    )
        CREATE NONCLUSTERED INDEX IX_Trips_ServiceDate_Status_Number
        ON dbo.Trips (ServiceDate, TripStatus, TrainNumber)
        INCLUDE (TrainID);

    -- 索引 2：由 StationID 查有停靠該站的班次。
    -- 原複合主鍵 (TripID, StationID) 適合由班次找車站；
    -- 新索引將順序反過來，並覆蓋時刻表查詢欄位。
    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.TripStops')
          AND name = N'IX_TripStops_Station_Trip'
    )
        CREATE NONCLUSTERED INDEX IX_TripStops_Station_Trip
        ON dbo.TripStops (StationID, TripID)
        INCLUDE (StopOrder, ArrivalTime, DepartureTime);

    -- 索引 3：會員 ID 篩選，再按照訂單日期及 ID 由新到舊排序。
    -- 原 IX_Bookings_UserID 先保留；新索引多了排序鍵和狀態，
    -- 屬於同前綴的擴充覆蓋索引；正式上線前可再評估是否合併。
    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Bookings')
          AND name = N'IX_Bookings_User_Date'
    )
        CREATE NONCLUSTERED INDEX IX_Bookings_User_Date
        ON dbo.Bookings (UserID, BookingDate DESC, BookingID DESC)
        INCLUDE (BookingStatus);

    COMMIT TRANSACTION;
    PRINT N'三個目標索引已完成建立（已存在者跳過）。';

    -- C：使用完全相同的 SQL 比較新增索引後的查詢。
    PRINT N'========== C：專題查詢 / 新增索引後 ==========';

    SET STATISTICS IO ON;
    SET STATISTICS TIME ON;
    EXEC sys.sp_executesql @Query,
        N'@Date DATE, @OriginID INT, @DestinationID INT, @UserID INT',
        @Date=@Date, @OriginID=@OriginID, @DestinationID=@DestinationID, @UserID=@UserID;
    SET STATISTICS IO OFF;
    SET STATISTICS TIME OFF;

    -- D/E：小型專題不一定會因索引而變快。
    -- 為了清楚展示索引的原理，建立 100,000 筆暫存模擬班次。
    -- 不複製任何真實會員資料、不新增正式 Trips，也不改原本八張表。
    IF OBJECT_ID(N'tempdb..#HSR_IndexDemo06') IS NOT NULL
        DROP TABLE #HSR_IndexDemo06;

    CREATE TABLE #HSR_IndexDemo06 (
        DemoID INT NOT NULL,
        ServiceDate DATE NOT NULL,
        TripStatus VARCHAR(20) NOT NULL,
        TrainNumber VARCHAR(10) NOT NULL,
        DemoPayload CHAR(120) NOT NULL
    );

    -- 五組十進位數字的交叉組合：10^5 = 100,000 筆。
    ;WITH Digits AS (
        SELECT D FROM (VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)) V(D)
    ), Numbers AS (
        SELECT A.D + B.D*10 + C.D*100 + D.D*1000 + E.D*10000 AS N
        FROM Digits A CROSS JOIN Digits B CROSS JOIN Digits C
        CROSS JOIN Digits D CROSS JOIN Digits E
    )
    INSERT INTO #HSR_IndexDemo06
        (DemoID, ServiceDate, TripStatus, TrainNumber, DemoPayload)
    SELECT N+1, DATEADD(DAY, N%1000, CONVERT(DATE, '20260101', 112)),
           CASE WHEN (N/1000)%5 = 0 THEN 'Cancelled' ELSE 'Scheduled' END,
           CONVERT(VARCHAR(10), N+1), REPLICATE('X', 120)
    FROM Numbers;

    DECLARE @DemoDate DATE = DATEADD(DAY, 123, CONVERT(DATE,'20260101',112));
    DECLARE @DemoRows INT, @BeforeMatches INT, @AfterMatches INT;
    SELECT @DemoRows = COUNT(*) FROM #HSR_IndexDemo06;

    -- D：沒有任何索引的 Heap，測量指定日期的班次數。
    PRINT N'========== D：暫存實驗 / 無索引 ==========';

    SET STATISTICS IO ON;
    SET STATISTICS TIME ON;
    SELECT @BeforeMatches = COUNT(*)
    FROM #HSR_IndexDemo06
    WHERE ServiceDate = @DemoDate AND TripStatus = 'Scheduled'
    OPTION (RECOMPILE);
    SET STATISTICS IO OFF;
    SET STATISTICS TIME OFF;
    SELECT N'D 無索引' AS TestPhase, @BeforeMatches AS MatchingTrips;

    -- 建立只用於暫存表的實驗索引（不會留在專題資料庫）。
    CREATE NONCLUSTERED INDEX IX_Demo_Date_Status_Number
    ON #HSR_IndexDemo06 (ServiceDate, TripStatus, TrainNumber);

    -- E：有索引，以相同條件、欄位、資料執行。
    PRINT N'========== E：暫存實驗 / 有索引 ==========';

    SET STATISTICS IO ON;
    SET STATISTICS TIME ON;
    SELECT @AfterMatches = COUNT(*)
    FROM #HSR_IndexDemo06
    WHERE ServiceDate = @DemoDate AND TripStatus = 'Scheduled'
    OPTION (RECOMPILE);
    SET STATISTICS IO OFF;
    SET STATISTICS TIME OFF;
    SELECT N'E 有索引' AS TestPhase, @AfterMatches AS MatchingTrips;

    DROP TABLE #HSR_IndexDemo06;

    -- F：列出索引欄位、排列方向、INCLUDE 欄位。
    -- 每一筆代表一個索引欄位（因此不會只有三列）。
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

    -- G：四項檢查；三個索引都已存在、啟用且屬非叢集索引，
    -- 暫存資料 100,000 筆，索引前後相同結果 80 筆。
    SELECT A.TableName + N' 索引' AS TestName,
           CASE WHEN EXISTS (
               SELECT 1 FROM sys.indexes I
               WHERE I.object_id = OBJECT_ID(N'dbo.' + A.TableName)
                 AND I.name = A.IndexName AND I.type = 2
                 AND I.is_disabled = 0 AND I.is_hypothetical = 0
           ) THEN 'PASS' ELSE 'FAIL' END AS Result
    FROM @Targets A
    UNION ALL
    SELECT N'暫存實驗查詢一致',
           CASE WHEN @DemoRows = 100000 AND @BeforeMatches = 80 AND @AfterMatches = 80
                THEN 'PASS' ELSE 'FAIL' END;

    SELECT @DemoRows AS DemoRows, @BeforeMatches AS BeforeIndexRows,
           @AfterMatches AS AfterIndexRows;
    PRINT N'第六階段執行完成！請確認四項 PASS，並在訊息頁籤比較 A/C 與 D/E 的 logical reads。';

END TRY
BEGIN CATCH
    SET STATISTICS IO OFF;
    SET STATISTICS TIME OFF;
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    IF OBJECT_ID(N'tempdb..#HSR_IndexDemo06') IS NOT NULL
        DROP TABLE #HSR_IndexDemo06;
    THROW;
END CATCH;
GO
