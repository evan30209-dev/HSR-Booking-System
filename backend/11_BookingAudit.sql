-- 第 11 階段：訂單異動稽核 Trigger
-- 僅新增 BookingAuditLog 與觸發程序；不修改既有 API 或預存程序。
-- 先完成 01~06 與 10；不需重新初始化已完成的資料庫。
-- 可重複執行；不回填舊訂單歷史，不刪除正式資料。
-- 請在本機課堂專題環境、沒有其他交易進行時執行。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> N'HSR_Booking_Final'
    OR OBJECT_ID(N'dbo.Bookings', N'U') IS NULL
    OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
    OR OBJECT_ID(N'dbo.usp_CreateBooking', N'P') IS NULL
    OR OBJECT_ID(N'dbo.usp_CancelBooking', N'P') IS NULL
BEGIN
    RAISERROR(N'資料庫或前置階段尚未完成，停止執行。', 16, 1);
    RETURN;
END;
IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束既有交易。', 16, 1);
    RETURN;
END;
SET IMPLICIT_TRANSACTIONS OFF;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. 第九張資料表：一筆訂單可有多筆異動紀錄。
    IF OBJECT_ID(N'dbo.BookingAuditLog', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.BookingAuditLog (
            AuditID BIGINT IDENTITY(1,1) NOT NULL,
            BookingID INT NOT NULL,
            EventType VARCHAR(20) NOT NULL,
            OldStatus VARCHAR(20) NULL,
            NewStatus VARCHAR(20) NOT NULL,
            ChangedAt DATETIME2 NOT NULL
                CONSTRAINT DF_BookingAuditLog_ChangedAt DEFAULT (SYSDATETIME()),
            CONSTRAINT PK_BookingAuditLog PRIMARY KEY (AuditID),
            CONSTRAINT FK_BookingAuditLog_Bookings FOREIGN KEY (BookingID)
                REFERENCES dbo.Bookings(BookingID),
            CONSTRAINT CK_BookingAuditLog_Status CHECK (
                NewStatus IN ('Pending', 'Confirmed', 'Cancelled')
                AND (
                    (EventType = 'Created' AND OldStatus IS NULL)
                    OR
                    (EventType = 'StatusChanged' AND OldStatus IS NOT NULL
                        AND OldStatus IN ('Pending', 'Confirmed', 'Cancelled')
                        AND OldStatus <> NewStatus)
                )
            )
        );
    END;

    -- 2. Trigger：SQL Server 在 INSERT / UPDATE 後自動執行。
    -- 使用動態 SQL 使 CREATE OR ALTER TRIGGER 自成批次，
    -- 並與建表、測試一起納入交易。
    EXEC sys.sp_executesql N'CREATE OR ALTER TRIGGER dbo.trg_Bookings_Audit
    ON dbo.Bookings
    AFTER INSERT, UPDATE
    AS
    BEGIN
        SET NOCOUNT ON;
        -- inserted：新資料；deleted：更新前資料。
        -- INSERT...SELECT 是寫入日誌，不是對呼叫端回傳結果集。
        -- 一次處理所有異動列，支援多筆訂單同時新增或更新。
        INSERT INTO dbo.BookingAuditLog
            (BookingID, EventType, OldStatus, NewStatus)
        SELECT i.BookingID,
               CASE WHEN d.BookingID IS NULL
                    THEN ''Created'' ELSE ''StatusChanged'' END,
               d.BookingStatus, i.BookingStatus
        FROM inserted AS i
        LEFT JOIN deleted AS d ON i.BookingID = d.BookingID
        WHERE d.BookingID IS NULL OR d.BookingStatus <> i.BookingStatus;
        -- 不使用獨立 SELECT、PRINT 或額外結果集。
        -- 不提交或回滾交易：讓原訂票／取消程序管理整筆交易。
    END;';
    ENABLE TRIGGER dbo.trg_Bookings_Audit ON dbo.Bookings;

    -- 3. 自動驗證：只建立兩筆臨時測試訂單，不產生車票。
    -- 使用 SAVE TRANSACTION，測試完成回滾資料但保留建表與 Trigger。
    DECLARE @UserID INT;
    SELECT @UserID = MIN(UserID) FROM dbo.Users;
    IF @UserID IS NULL
        RAISERROR(N'缺少測試會員，請先完成 02。', 16, 1);

    DECLARE @TestIDs TABLE (BookingID INT PRIMARY KEY);
    SAVE TRANSACTION AuditTest;

    INSERT INTO dbo.Bookings (UserID, BookingStatus)
    OUTPUT inserted.BookingID INTO @TestIDs
    VALUES (@UserID, 'Confirmed'), (@UserID, 'Confirmed');

    -- T01：兩筆新增均被記錄。
    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID
        WHERE a.EventType = 'Created' AND a.OldStatus IS NULL
          AND a.NewStatus = 'Confirmed') <> 2
        RAISERROR(N'T01：新增訂單稽核失敗。', 16, 1);

    -- T02：多筆更新均被記錄。
    UPDATE b SET BookingStatus = 'Cancelled'
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;

    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID
        WHERE a.EventType = 'StatusChanged' AND a.OldStatus = 'Confirmed'
          AND a.NewStatus = 'Cancelled') <> 2
        RAISERROR(N'T02：取消訂單稽核失敗。', 16, 1);

    -- T03：相同狀態或非狀態欄位更新，不重複產生日誌。
    UPDATE b SET BookingStatus = 'Cancelled'
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;
    UPDATE b SET BookingDate = BookingDate
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;
    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID) <> 4
        RAISERROR(N'T03：不應產生多餘日誌。', 16, 1);

    -- T04：訂單交易回滾時，對應稽核紀錄也一併回滾。
    ROLLBACK TRANSACTION AuditTest;
    IF EXISTS (SELECT 1 FROM dbo.Bookings AS b
               JOIN @TestIDs AS t ON b.BookingID = t.BookingID)
       OR EXISTS (SELECT 1 FROM dbo.BookingAuditLog AS a
                  JOIN @TestIDs AS t ON a.BookingID = t.BookingID)
        RAISERROR(N'T04：測試資料回滾失敗。', 16, 1);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- 4. 下方結果集只由本安裝腳本回傳，Trigger 本身沒有結果集。
SELECT TestNo, TestName, Result
FROM (VALUES
    (1, N'新增多筆訂單自動記錄', 'PASS'),
    (2, N'取消多筆訂單自動記錄', 'PASS'),
    (3, N'無狀態變化不重複記錄', 'PASS'),
    (4, N'交易回滾同步清除測試資料', 'PASS')
) AS Tests(TestNo, TestName, Result)
ORDER BY TestNo;

SELECT name AS TriggerName, is_disabled
FROM sys.triggers
WHERE object_id = OBJECT_ID(N'dbo.trg_Bookings_Audit');

SELECT COUNT(*) AS TotalTables FROM sys.tables WHERE is_ms_shipped = 0;

-- 首次建立後通常沒有資料，因測試已回滾；舊訂單也不回填。
-- 真正呼叫訂票及取消 API 後，此查詢會看到新增與取消紀錄。
SELECT TOP (50) AuditID, BookingID, EventType, OldStatus, NewStatus, ChangedAt
FROM dbo.BookingAuditLog
ORDER BY AuditID DESC;
