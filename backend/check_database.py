"""先執行本檔，確認 Python 可真正連接 SQL Server。"""
from contextlib import closing
import pyodbc
from db import connect, SERVER, DRIVER

print("SQL Server:", SERVER)
print("ODBC drivers:", pyodbc.drivers())
if DRIVER not in pyodbc.drivers():
    raise SystemExit("找不到指定的 ODBC 驅動程式，請安裝 Driver 18。")

try:
    with closing(connect()) as conn, closing(conn.cursor()) as cur:
        cur.execute("""
            SELECT DB_NAME() AS DatabaseName,
                   (SELECT COUNT(*) FROM dbo.Stations) AS Stations,
                   (SELECT COUNT(*) FROM dbo.Trips) AS Trips,
                   (SELECT COUNT(*) FROM dbo.Seats) AS Seats,
                   (SELECT COUNT(*) FROM dbo.Bookings) AS Bookings
        """)
        names = [c[0] for c in cur.description]
        print(dict(zip(names, cur.fetchone())))
        cur.execute("""
            SELECT COUNT(*) FROM sys.views
            WHERE schema_id = SCHEMA_ID('dbo')
            AND name IN ('vw_TripTimetable','vw_TripRoutes','vw_TicketDetails',
                         'vw_BookingSummary','vw_ActiveTicketRanges','vw_TripSalesSummary')
        """)
        views = cur.fetchone()[0]
        cur.execute("""
            SELECT COUNT(*) FROM sys.procedures WHERE schema_id = SCHEMA_ID('dbo')
            AND name IN ('usp_CreateBooking','usp_CancelBooking','usp_CheckSeatConflict')
        """)
        procedures = cur.fetchone()[0]
        print("Views:", views, "| Stored procedures:", procedures)
        if views != 6 or procedures != 3:
            raise SystemExit("缺少前面階段的 View 或預存程序。")
        print("PASS: SQL Server connection successful!")
except pyodbc.Error as exc:
    print("FAIL: SQL Server connection/query failed:", exc)
    raise SystemExit(1)
