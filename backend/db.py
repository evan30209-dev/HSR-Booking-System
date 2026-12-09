"""SQL Server 連線：支援雲端 Azure SQL Database（SQL 驗證）與本機 SQL Server Express（Windows 驗證）。"""
import os
import pyodbc

# 預設資料庫名稱；若雲端環境有指定 DB_NAME 則優先採用。
DATABASE = os.environ.get("DB_NAME", "HSR_Booking_Final").strip() or "HSR_Booking_Final"
# 若有設定雲端 DB_SERVER 則顯示雲端位址，否則沿用本機 SQLEXPRESS 預設值（供 check_database.py 參考）。
SERVER = (
    os.environ.get("DB_SERVER", "").strip()
    or os.environ.get("HSR_DB_SERVER", r"localhost\SQLEXPRESS")
)
DRIVER = os.environ.get("HSR_ODBC_DRIVER", "ODBC Driver 18 for SQL Server")


def connect():
    # autocommit=True 是必要的：04 的預存程序自行管理交易，
    # 不應由 Python 先開啟另一層外部交易。
    db_server = os.environ.get("DB_SERVER", "").strip()
    db_user = os.environ.get("DB_USER", "").strip()
    db_password = os.environ.get("DB_PASSWORD", "")
    db_name = os.environ.get("DB_NAME", "HSR_Booking_Final").strip() or "HSR_Booking_Final"

    if db_server and db_user and db_password:
        # 雲端部署模式（Azure SQL Database / SQL 驗證）
        server_spec = (
            db_server
            if db_server.lower().startswith("tcp:")
            else f"tcp:{db_server},1433"
        )
        return pyodbc.connect(
            f"DRIVER={{{DRIVER}}};SERVER={server_spec};DATABASE={db_name};"
            f"UID={db_user};PWD={db_password};"
            "Encrypt=yes;TrustServerCertificate=no;Connection Timeout=30;",
            autocommit=True,
            timeout=30,
        )

    # 本機課堂開發模式（Windows 整合驗證，與原本 localhost\SQLEXPRESS 完全相容）
    local_server = os.environ.get("HSR_DB_SERVER", r"localhost\SQLEXPRESS")
    return pyodbc.connect(
        f"DRIVER={{{DRIVER}}};SERVER={local_server};DATABASE={db_name};"
        "Trusted_Connection=yes;Encrypt=yes;TrustServerCertificate=yes;",
        autocommit=True,
        timeout=5,
    )
