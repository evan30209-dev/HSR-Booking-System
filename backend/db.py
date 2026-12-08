"""SQL Server 連線：沿用 Windows 驗證與先前的期末專題資料庫。"""
import os
import pyodbc

# 若 SSMS 連線名稱不同，才需要修改這一行或設定 HSR_DB_SERVER。
SERVER = os.environ.get("HSR_DB_SERVER", r"localhost\SQLEXPRESS")
DATABASE = "HSR_Booking_Final"
DRIVER = os.environ.get("HSR_ODBC_DRIVER", "ODBC Driver 18 for SQL Server")


def connect():
    # 本機課堂開發用的自簽憑證設定；正式部署須驗證伺服器憑證。
    # autocommit=True 是必要的：04 的預存程序自行管理交易，
    # 不應由 Python 先開啟另一層外部交易。
    return pyodbc.connect(
        f"DRIVER={{{DRIVER}}};SERVER={SERVER};DATABASE={DATABASE};"
        "Trusted_Connection=yes;Encrypt=yes;TrustServerCertificate=yes;",
        autocommit=True,
        timeout=5,
    )
