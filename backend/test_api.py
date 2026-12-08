"""端到端測試，需要 app.py 已在另一個 CMD 運行。
   測試成功會保留一筆取消的測試訂單，不修改原始訂單。
"""
import json
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError

BASE = "http://127.0.0.1:5000"


def call(path, method="GET", payload=None, token=None, expected=200):
    headers = {}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=30) as resp:
            status, response = resp.status, json.load(resp)
    except HTTPError as exc:
        status, response = exc.code, json.load(exc)
    if status != expected or response.get("ok") != (expected < 400):
        raise AssertionError(f"{method} {path}: HTTP {status} {response}")
    return response


def login(email):
    return call("/api/login", "POST", {"email": email, "password": "Demo1234!"})["data"]["token"]


def main():
    booking_id = None
    token = None
    try:
        health = call("/api/health")["data"]
        assert health["DatabaseName"] == "HSR_Booking_Final"
        print("01 PASS: 資料庫連線")

        stations = call("/api/stations")["data"]
        ids = {s["StationName"]: s["StationID"] for s in stations}
        assert len(stations) == 12
        print("02 PASS: 查詢 12 個車站")

        days = call("/api/dates")["data"]
        assert days
        args = {"origin_id": ids["台北"], "destination_id": ids["台中"]}
        trips = call("/api/trips?" + urlencode({"date": days[0]["ServiceDate"], **args}))["data"]
        assert trips
        trip = next(t for t in trips if t["TrainNumber"] == "0613")
        print("03 PASS: 查詢班次")

        path = f"/api/trips/{trip['TripID']}/seats?" + urlencode(args)
        seats = call(path)["data"]
        free = next(s for s in seats["Seats"] if s["Available"] and s["SeatClass"] == "標準車廂")
        print("04 PASS: 查詢可用座位，空位", seats["TotalAvailable"])

        token = login("test@example.com")
        token2 = login("demo2@example.com")
        print("05 PASS: 會員登入")

        assert call("/api/bookings", expected=401)["code"] == "UNAUTHORIZED"
        print("06 PASS: 未登入禁止查詢訂單")

        payload = {"trip_id": trip["TripID"], "seat_id": free["SeatID"],
                   **args, "passenger_name": "API測試乘客"}
        booked = call("/api/bookings", "POST", payload, token, 201)["data"]
        booking_id = booked["BookingID"]
        assert booked["BookingStatus"] == "Confirmed"
        print("07 PASS: 訂票，BookingID", booking_id)

        err = call("/api/bookings", "POST", payload, token2, 409)
        assert err["code"] == "SQL_51007"
        print("08 PASS: 拒絕重疊訂票")

        hist = call("/api/bookings", token=token)["data"]
        assert any(b["BookingID"] == booking_id and b["BookingStatus"] == "Confirmed" for b in hist)
        print("09 PASS: 查詢本人訂單")

        cancel_path = f"/api/bookings/{booking_id}/cancel"
        assert call(cancel_path, "POST", {}, token2, 404)["code"] == "SQL_51008"
        print("10 PASS: 拒絕取消別人的訂單")

        canceled = call(cancel_path, "POST", {}, token)["data"]
        assert canceled["BookingStatus"] == "Cancelled"
        refreshed = call(path)["data"]
        assert any(s["SeatID"] == free["SeatID"] and s["Available"] for s in refreshed["Seats"])
        booking_id = None
        print("11 PASS: 取消訂票及釋放座位")
        print("全部 11 項 API 測試 PASS！")
    finally:
        if booking_id is not None and token:
            try:
                call(f"/api/bookings/{booking_id}/cancel", "POST", {}, token)
            except Exception as exc:
                print("測試清理失敗，請手動取消本次測試訂單", booking_id, exc)


if __name__ == "__main__":
    main()
