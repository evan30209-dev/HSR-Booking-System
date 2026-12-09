-- 第 11 階段：訂單異動稽核 Trigger（Azure SQL Database 專用版）
-- 前置：01~06 與 10。建立第 9 張表 BookingAuditLog 與 trg_Bookings_Audit。可重複執行。

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() = N'master'
BEGIN
    RAISERROR(N'目前連線於 master 系統資料庫，請直接連線至您的 Azure SQL 目標資料庫後再執行。', 16, 1);
    RETURN;
END;

IF OBJECT_ID(N'dbo.Bookings', N'U') IS NULL
    OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
    OR OBJECT_ID(N'dbo.usp_CreateBooking', N'P') IS NULL
    OR OBJECT_ID(N'dbo.usp_CancelBooking', N'P') IS NULL
BEGIN
    RAISERROR(N'前置資料表或預存程序尚未完成，停止執行。', 16, 1);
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
    EXEC sys.sp_executesql N'CREATE OR ALTER TRIGGER dbo.trg_Bookings_Audit
    ON dbo.Bookings
    AFTER INSERT, UPDATE
    AS
    BEGIN
        SET NOCOUNT ON;
        INSERT INTO dbo.BookingAuditLog
            (BookingID, EventType, OldStatus, NewStatus)
        SELECT i.BookingID,
               CASE WHEN d.BookingID IS NULL
                    THEN ''Created'' ELSE ''StatusChanged'' END,
               d.BookingStatus, i.BookingStatus
        FROM inserted AS i
        LEFT JOIN deleted AS d ON i.BookingID = d.BookingID
        WHERE d.BookingID IS NULL OR d.BookingStatus <> i.BookingStatus;
    END;';
    ENABLE TRIGGER dbo.trg_Bookings_Audit ON dbo.Bookings;

    -- 3. 自動驗證（SAVE TRANSACTION 測試完成後回滾測試列，保留建表與 Trigger）。
    DECLARE @UserID INT;
    SELECT @UserID = MIN(UserID) FROM dbo.Users;
    IF @UserID IS NULL
        RAISERROR(N'缺少測試會員，請先完成 02。', 16, 1);

    DECLARE @TestIDs TABLE (BookingID INT PRIMARY KEY);
    SAVE TRANSACTION AuditTest;

    INSERT INTO dbo.Bookings (UserID, BookingStatus)
    OUTPUT inserted.BookingID INTO @TestIDs
    VALUES (@UserID, 'Confirmed'), (@UserID, 'Confirmed');

    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID
        WHERE a.EventType = 'Created' AND a.OldStatus IS NULL
          AND a.NewStatus = 'Confirmed') <> 2
        RAISERROR(N'T01：新增訂單稽核失敗。', 16, 1);

    UPDATE b SET BookingStatus = 'Cancelled'
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;

    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID
        WHERE a.EventType = 'StatusChanged' AND a.OldStatus = 'Confirmed'
          AND a.NewStatus = 'Cancelled') <> 2
        RAISERROR(N'T02：取消訂單稽核失敗。', 16, 1);

    UPDATE b SET BookingStatus = 'Cancelled'
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;
    UPDATE b SET BookingDate = BookingDate
    FROM dbo.Bookings AS b JOIN @TestIDs AS t ON b.BookingID = t.BookingID;
    IF (SELECT COUNT(*) FROM dbo.BookingAuditLog AS a
        JOIN @TestIDs AS t ON a.BookingID = t.BookingID) <> 4
        RAISERROR(N'T03：不應產生多餘日誌。', 16, 1);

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
GO
