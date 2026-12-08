"""HSR 高鐵後端 API：本機課堂示範，不包含前端或正式支付。
   讀取使用 05 Views，訂票及取消使用 04 Stored Procedures。
"""
from contextlib import closing
from datetime import date, datetime
from decimal import Decimal
from functools import wraps
import os
import re
import secrets
import pyodbc
from flask import Flask, g, jsonify, request
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.exceptions import HTTPException
from db import connect

app = Flask(__name__)
app.json.ensure_ascii = False
app.config["MAX_CONTENT_LENGTH"] = 16384
# 本機示範若未指定金鑰，使用安全隨機金鑰；重啟後須重新登入。
signer = URLSafeTimedSerializer(
    os.environ.get("HSR_SECRET_KEY") or secrets.token_hex(32),
    salt="hsr-login-v1",
)
TOKEN_TTL = 3600


class ApiError(Exception):
    def __init__(self, message, status=400, code="BAD_REQUEST"):
        self.message, self.status, self.code = message, status, code


@app.errorhandler(ApiError)
def api_error(exc):
    return jsonify(ok=False, error=exc.message, code=exc.code), exc.status


@app.errorhandler(HTTPException)
def http_error(exc):
    return jsonify(ok=False, error=exc.name, code=f"HTTP_{exc.code}"), exc.code


@app.errorhandler(pyodbc.Error)
def database_error(exc):
    # 將 SQL Server 的預期自訂錯誤轉成 HTTP 狀態；不把內部 SQL 細節回傳。
    messages = {
        51001: (400, "座位或班次不合法"),
        51002: (400, "起迄站或方向不合法"),
        51003: (503, "目前訂票繁忙，請稍後再試"),
        51004: (401, "會員不存在，請重新登入"),
        51005: (400, "乘客姓名不可空白"),
        51006: (409, "班次不存在或已停止售票"),
        51007: (409, "座位區間重疊，請選擇其他座位"),
        51008: (404, "訂單不存在或不屬於此會員"),
    }
    match = re.search(r"\((5100[1-8])\)", str(exc))
    if match:
        code = int(match.group(1))
        status, message = messages[code]
        return jsonify(ok=False, error=message, code=f"SQL_{code}"), status
    app.logger.error("SQL Server error: %s", exc)
    return jsonify(ok=False, error="資料庫操作失敗，請查看後端 CMD", code="DATABASE_ERROR"), 500


def db():
    if "conn" not in g:
        g.conn = connect()
    return g.conn


@app.teardown_appcontext
def close_db(_error):
    conn = g.pop("conn", None)
    if conn is not None:
        conn.close()


def json_value(value):
    # ISO 日期時間；Decimal 金額轉十進位字串，避免浮點誤差。
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def query(sql, *params):
    """參數使用 ?，不得拼接使用者輸入至 SQL（防 SQL Injection）。"""
    with closing(db().cursor()) as cur:
        cur.execute(sql, *params)
        # 處理預存程序可能先回傳非資料列結果的狀況。
        while cur.description is None:
            if not cur.nextset():
                return []
        names = [col[0] for col in cur.description]
        return [dict(zip(names, map(json_value, row))) for row in cur.fetchall()]


def result(data, status=200):
    return jsonify(ok=True, data=data), status


def body():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise ApiError("請提供 JSON 物件")
    return payload


def positive_int(value, name):
    # 不接受 bool、浮點或 SQL INT 範圍外的數字。
    if type(value) is int:
        n = value
    elif isinstance(value, str) and re.fullmatch(r"[0-9]{1,10}", value):
        n = int(value)
    else:
        raise ApiError(f"{name} 必須為正整數")
    if not 1 <= n <= 2147483647:
        raise ApiError(f"{name} 超出範圍")
    return n


def text_field(payload, key, max_len, strip=True):
    v = payload.get(key)
    if not isinstance(v, str):
        raise ApiError(f"{key} 必須為文字")
    if strip:
        v = v.strip()
    # SQL Server NVARCHAR 長度以 UTF-16 code unit 計算。
    if not v or len(v.encode("utf-16-le", errors="surrogatepass")) // 2 > max_len:
        raise ApiError(f"{key} 不可空白或超過 {max_len} 字元")
    if any(0xD800 <= ord(c) <= 0xDFFF for c in v):
        raise ApiError(f"{key} 含不合法字元")
    return v


def route_ids(source):
    origin = positive_int(source.get("origin_id"), "origin_id")
    dest = positive_int(source.get("destination_id"), "destination_id")
    if origin == dest:
        raise ApiError("起站與迄站不得相同")
    return origin, dest


def require_login(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            raise ApiError("請先登入", 401, "UNAUTHORIZED")
        try:
            data = signer.loads(auth[7:], max_age=TOKEN_TTL)
            g.user_id = positive_int(data["uid"], "UserID")
        except (BadSignature, SignatureExpired, KeyError, TypeError, ApiError):
            raise ApiError("登入憑證無效或已過期，請重新登入", 401, "UNAUTHORIZED")
        return fn(*args, **kwargs)
    return wrapped


@app.get("/")
def home():
    return result({"service": "HSR Booking API", "health": "/api/health"})


@app.get("/api/health")
def health():
    return result(query("""
        SELECT DB_NAME() AS DatabaseName,
            (SELECT COUNT(*) FROM dbo.Stations) AS Stations,
            (SELECT COUNT(*) FROM dbo.Trips) AS Trips,
            (SELECT COUNT(*) FROM dbo.Seats) AS Seats
    """)[0])


@app.get("/api/stations")
def stations():
    # StationID 是識別碼，不用它比較行車方向。
    return result(query("SELECT StationID, StationName FROM dbo.Stations ORDER BY StationID"))


@app.get("/api/dates")
def dates():
    # 使用資料庫內的測試日期，避免系統日期改變後查不到固定測試資料。
    return result(query("""
        SELECT DISTINCT ServiceDate FROM dbo.Trips
        WHERE TripStatus='Scheduled' ORDER BY ServiceDate
    """))


@app.get("/api/trips")
def trips():
    origin, dest = route_ids(request.args)
    try:
        day = date.fromisoformat(request.args.get("date", ""))
    except (ValueError, TypeError):
        raise ApiError("date 請使用 YYYY-MM-DD 格式")
    return result(query("""
        SELECT TripID, TrainNumber, ServiceDate, OriginStationID, OriginStation,
               DestinationStationID, DestinationStation, DepartureTime,
               ArrivalTime, TravelMinutes, StandardPrice, BusinessPrice
        FROM dbo.vw_TripRoutes
        WHERE ServiceDate=? AND OriginStationID=? AND DestinationStationID=?
        ORDER BY DepartureTime, TripID
    """, day, origin, dest))


@app.get("/api/trips/<int:trip_id>/seats")
def seats(trip_id):
    trip_id = positive_int(trip_id, "trip_id")
    origin, dest = route_ids(request.args)
    route = query("""
        SELECT TrainID, StartOrder, EndOrder, StandardPrice, BusinessPrice
        FROM dbo.vw_TripRoutes
        WHERE TripID=? AND OriginStationID=? AND DestinationStationID=?
    """, trip_id, origin, dest)
    if not route:
        raise ApiError("查無可售票的班次區間", 404, "ROUTE_NOT_FOUND")
    r = route[0]
    rows = query("""
        SELECT S.SeatID, S.CarNumber, S.SeatNumber, S.SeatClass,
               CAST(CASE WHEN EXISTS (
                   SELECT 1 FROM dbo.vw_ActiveTicketRanges V
                   WHERE V.TripID=? AND V.SeatID=S.SeatID
                       AND V.StartOrder < ? AND V.EndOrder > ?
               ) THEN 0 ELSE 1 END AS BIT) AS Available
        FROM dbo.Seats S
        WHERE S.TrainID=?
        ORDER BY S.CarNumber, LEN(S.SeatNumber), S.SeatNumber
    """, trip_id, r["EndOrder"], r["StartOrder"], r["TrainID"])
    return result({"TripID": trip_id, "OriginStationID": origin,
                   "DestinationStationID": dest,
                   "TotalAvailable": sum(bool(s["Available"]) for s in rows),
                   "StandardPrice": r["StandardPrice"], "BusinessPrice": r["BusinessPrice"],
                   "Seats": rows})


@app.post("/api/register")
def register():
    p = body()
    name = text_field(p, "name", 50)
    email = text_field(p, "email", 100).lower()
    password = text_field(p, "password", 128, strip=False)
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or not email.isascii():
        raise ApiError("電子郵件格式不正確")
    if len(password) < 8:
        raise ApiError("密碼至少需要 8 個字元")
    try:
        rows = query("""
            INSERT INTO dbo.Users (UserName, Email, PasswordHash)
            OUTPUT inserted.UserID, inserted.UserName, inserted.Email
            VALUES (?, ?, ?)
        """, name, email, generate_password_hash(password))
    except pyodbc.Error as exc:
        if re.search(r"\((2601|2627)\)", str(exc)):
            raise ApiError("此電子郵件已註冊", 409, "EMAIL_EXISTS")
        raise
    return result(rows[0], 201)


@app.post("/api/login")
def login():
    p = body()
    email = text_field(p, "email", 100).lower()
    password = text_field(p, "password", 128, strip=False)
    rows = query("""
        SELECT UserID, UserName, Email, PasswordHash FROM dbo.Users WHERE Email=?
    """, email)
    if not rows or not check_password_hash(rows[0]["PasswordHash"], password):
        raise ApiError("電子郵件或密碼錯誤", 401, "INVALID_LOGIN")
    user = rows[0]
    token = signer.dumps({"uid": user["UserID"]})
    return result({"token": token, "expires_in": TOKEN_TTL,
                   "user": {k: user[k] for k in ("UserID", "UserName", "Email")}})


@app.get("/api/bookings")
@require_login
def bookings():
    # UserID 來自已驗證 token，不接受前端任意指定他人 ID。
    summary = query("""
        SELECT BookingID, BookingDate, BookingStatus, TotalTickets,
               ActiveTickets, CancelledTickets, OriginalAmount, ConfirmedTicketAmount
        FROM dbo.vw_BookingSummary WHERE UserID=?
        ORDER BY BookingDate DESC, BookingID DESC
    """, g.user_id)
    details = query("""
        SELECT BookingID, TicketID, PassengerName, TrainNumber, ServiceDate,
               OriginStation, DestinationStation, DepartureTime, ArrivalTime,
               CarNumber, SeatNumber, SeatClass, Price, TicketStatus
        FROM dbo.vw_TicketDetails WHERE UserID=?
        ORDER BY BookingID, TicketID
    """, g.user_id)
    by_booking = {}
    for row in details:
        by_booking.setdefault(row["BookingID"], []).append(row)
    for order in summary:
        order["Tickets"] = by_booking.get(order["BookingID"], [])
    return result(summary)


@app.post("/api/bookings")
@require_login
def create_booking():
    p = body()
    origin, dest = route_ids(p)
    trip_id = positive_int(p.get("trip_id"), "trip_id")
    seat_id = positive_int(p.get("seat_id"), "seat_id")
    passenger = text_field(p, "passenger_name", 50)
    # 不接受前端票價；04 預存程序負責算價、鎖定、檢查及交易。
    rows = query("""
        EXEC dbo.usp_CreateBooking @UserID=?, @TripID=?, @SeatID=?,
            @OriginStationID=?, @DestinationStationID=?, @PassengerName=?
    """, g.user_id, trip_id, seat_id, origin, dest, passenger)
    if not rows:
        raise ApiError("資料庫未回傳訂票結果，請先查詢訂單再決定是否重試", 500, "NO_RESULT")
    return result(rows[0], 201)


@app.post("/api/bookings/<int:booking_id>/cancel")
@require_login
def cancel_booking(booking_id):
    booking_id = positive_int(booking_id, "booking_id")
    rows = query("EXEC dbo.usp_CancelBooking @UserID=?, @BookingID=?", g.user_id, booking_id)
    if not rows:
        raise ApiError("資料庫未回傳取消結果", 500, "NO_RESULT")
    return result(rows[0])


if __name__ == "__main__":
    # 僅本機課堂測試；不開啟 debug、不對外網提供服務。
    app.run(host="127.0.0.1", port=5000, debug=False)
