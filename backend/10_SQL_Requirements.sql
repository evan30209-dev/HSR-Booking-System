-- 第 10 階段：補齊 SQL 語法要求（ALTER TABLE、CRUD DELETE、第二個 HAVING）
-- 適用 HSR_Booking_Final，先完成 01~06。
-- 保留八張正式資料表與既有資料；僅新增會員姓名非空白 CHECK 約束。
-- DELETE 只操作本次連線的暫存訂票草稿，絕不刪除正式會員、訂單或車票。
-- 可重複執行。建議在本機專題環境、無其他寫入工作時測試。

USE HSR_Booking_Final;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;

IF DB_NAME() <> N'HSR_Booking_Final'
   OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Bookings', N'U') IS NULL
   OR OBJECT_ID(N'dbo.Tickets', N'U') IS NULL
BEGIN
    RAISERROR(N'資料庫或必要資料表不正確，停止執行。', 16, 1);
    RETURN;
END;

IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'請先結束既有交易，再執行本腳本。', 16, 1);
    RETURN;
END;
SET IMPLICIT_TRANSACTIONS OFF;

DECLARE @Results TABLE (
    TestNo INT PRIMARY KEY,
    TestName NVARCHAR(100),
    Result VARCHAR(10)
);

BEGIN TRY
    -- 1. ALTER TABLE：補上有意義的資料完整性限制。
    -- API 本來就禁止空白姓名；將此規則延伸到 SQL Server。
    -- WITH CHECK 同時檢查既有資料，若有不合法資料會失敗而不修改資料。
    BEGIN TRANSACTION;
    IF NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints
        WHERE parent_object_id = OBJECT_ID(N'dbo.Users')
          AND name = N'CK_Users_UserName_NotBlank'
    )
    BEGIN
        ALTER TABLE dbo.Users WITH CHECK
        ADD CONSTRAINT CK_Users_UserName_NotBlank
        CHECK (LEN(LTRIM(RTRIM(UserName))) > 0);
    END;
    IF NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints
        WHERE parent_object_id = OBJECT_ID(N'dbo.Users')
          AND name = N'CK_Users_UserName_NotBlank'
          AND is_disabled = 0
          AND is_not_trusted = 0
    )
        RAISERROR(N'姓名約束不存在、停用或未受信任。', 16, 1);

    COMMIT TRANSACTION;

    INSERT INTO @Results VALUES (1, N'ALTER TABLE：會員姓名 CHECK 約束', 'PASS');
    SELECT name AS ConstraintName, definition AS ConstraintDefinition,
           is_disabled, is_not_trusted
    FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'dbo.Users')
      AND name = N'CK_Users_UserName_NotBlank';

    -- 2. CRUD：模擬尚未送出的訂票草稿管理。
    -- #BookingDraftDemo 是暫存表，不會成為正式第九張資料表。
    -- 已成立的正式訂單仍採 UPDATE Cancelled 保留歷史。
    IF OBJECT_ID(N'tempdb..#BookingDraftDemo') IS NOT NULL
        DROP TABLE #BookingDraftDemo;

    CREATE TABLE #BookingDraftDemo (
        DraftID INT PRIMARY KEY,
        PassengerName NVARCHAR(50) NOT NULL,
        DraftStatus VARCHAR(20) NOT NULL
    );

    INSERT INTO #BookingDraftDemo (DraftID, PassengerName, DraftStatus)
    VALUES (1, N'測試乘客甲', 'Draft'), (2, N'測試乘客乙', 'Draft');

    SELECT N'INSERT 後' AS Step, * FROM #BookingDraftDemo ORDER BY DraftID;

    UPDATE #BookingDraftDemo SET DraftStatus = 'Discarded' WHERE DraftID = 2;
    SELECT N'UPDATE 後' AS Step, * FROM #BookingDraftDemo ORDER BY DraftID;

    -- 只刪除標記為廢棄的暫存草稿。
    DELETE FROM #BookingDraftDemo
    WHERE DraftID = 2 AND DraftStatus = 'Discarded';
    DECLARE @DeletedRows INT = @@ROWCOUNT;

    SELECT N'DELETE 後' AS Step, * FROM #BookingDraftDemo ORDER BY DraftID;

    IF @DeletedRows <> 1
       OR (SELECT COUNT(*) FROM #BookingDraftDemo) <> 1
       OR NOT EXISTS (SELECT 1 FROM #BookingDraftDemo WHERE DraftID = 1)
        RAISERROR(N'暫存草稿 CRUD 測試失敗。', 16, 1);

    DROP TABLE #BookingDraftDemo;
    INSERT INTO @Results VALUES (2, N'CRUD：安全 DELETE 暫存廢棄草稿', 'PASS');

    -- 3. 第二個 HAVING：會員有效票面金額超過 500 元。
    -- WHERE 先篩選有效車票，GROUP BY 按會員彙總，
    -- HAVING 再依聚合結果 SUM 篩選。
    SELECT U.UserID, U.UserName,
           COUNT(K.TicketID) AS ActiveTickets,
           SUM(K.Price) AS TotalActiveAmount
    FROM dbo.Users AS U
    JOIN dbo.Bookings AS B ON B.UserID = U.UserID
    JOIN dbo.Tickets AS K ON K.BookingID = B.BookingID
    WHERE B.BookingStatus = 'Confirmed' AND K.TicketStatus = 'Active'
    GROUP BY U.UserID, U.UserName
    HAVING SUM(K.Price) > 500.00
    ORDER BY TotalActiveAmount DESC, U.UserID;

    -- 不依賴正式資料是否仍有超過門檻的會員；
    -- 另以固定小資料驗證 HAVING 條件的邊界（500 不納入）。
    DECLARE @AmountDemo TABLE (UserID INT, Price DECIMAL(10,2));
    INSERT INTO @AmountDemo VALUES (1, 500.00), (1, 500.00), (2, 500.00);
    DECLARE @Qualified TABLE (UserID INT, TotalAmount DECIMAL(38,2));
    INSERT INTO @Qualified
    SELECT UserID, SUM(Price)
    FROM @AmountDemo
    GROUP BY UserID
    HAVING SUM(Price) > 500.00;

    IF (SELECT COUNT(*) FROM @Qualified) <> 1
       OR NOT EXISTS (SELECT 1 FROM @Qualified WHERE UserID=1 AND TotalAmount=1000.00)
        RAISERROR(N'HAVING 邊界測試失敗。', 16, 1);
    INSERT INTO @Results VALUES (3, N'HAVING：會員有效票面金額超過 500 元', 'PASS');

    SELECT TestNo, TestName, Result FROM @Results ORDER BY TestNo;
    PRINT N'第十階段補強完成。請確認三項 PASS。';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    IF OBJECT_ID(N'tempdb..#BookingDraftDemo') IS NOT NULL
        DROP TABLE #BookingDraftDemo;
    DECLARE @ErrorMessage NVARCHAR(2048) = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @ErrorMessage);
END CATCH;
GO
