"""第 08 階段：離線 AI 班次推薦（字元 n-gram + 1-NN 意圖分類）。
放在 app.py 同一層；不需安裝其他套件、不修改既有 SQL 資料。
"""
from collections import Counter
from datetime import date
from math import sqrt
import re
import sys

# 人工標記的小型訓練資料：句子 -> 旅客偏好（類別）。
TRAINING = {
    "fastest": ["我想最快到達", "越快越好", "最短乘車時間", "趕時間想搭最快的車",
                "希望車程最短", "想早點抵達", "最快到台中"],
    "earliest": ["最早出發", "早上第一班", "想搭最早的車", "一大早就出發",
                 "越早出發越好", "想趕早班車", "第一班車"],
    "latest": ["最晚出發", "最後一班車", "我想晚一點出發", "晚上再搭車",
               "希望晚點出發", "想搭晚班車", "越晚出發越好"],
    "cheapest": ["越便宜越好", "想省錢", "最低票價", "我想搭最便宜的車",
                 "預算有限", "希望票價最低", "我要省錢"],
    "most_seats": ["空位最多", "剩餘座位最多", "想找有比較多空位的班次",
                   "希望座位充足", "人少一點", "想要較多空位", "剩最多座位"],
}
LABELS = {
    "fastest": "最短車程", "earliest": "最早出發", "latest": "最晚出發",
    "cheapest": "最低標準車廂票價", "most_seats": "最多可用標準座位",
}


def features(s):
    # 文字正規化後，以單字元及相鄰兩字元作特徵；不需中文斷詞套件。
    s = re.sub(r"[^\w]", "", s.lower()).replace("臺", "台")
    return Counter(list(s) + [s[i:i+2] for i in range(len(s)-1)])


def cosine(a, b):
    norm = sqrt(sum(v*v for v in a.values()) * sum(v*v for v in b.values()))
    return sum(v * b.get(k, 0) for k, v in a.items()) / norm if norm else 0


MODEL = [(label, phrase, features(phrase))
         for label, phrases in TRAINING.items() for phrase in phrases]


def predict(text):
    # 1-nearest neighbor：以餘弦相似度最高的訓練句子決定類別。
    f = features(text)
    score, label, phrase = max((cosine(f, vec), label, phrase)
                                for label, phrase, vec in MODEL)
    return label, round(score, 4), phrase


def rank(rows, intent):
    # 依真實資料庫查詢結果排序，不捏造班次；無可用標準座位者排除。
    keys = {
        "fastest": lambda r: (r["TravelMinutes"], r["DepartureTime"]),
        "earliest": lambda r: (r["DepartureTime"], r["TravelMinutes"]),
        "latest": lambda r: (r["DepartureTime"],),
        "cheapest": lambda r: (float(r["StandardPrice"]), r["DepartureTime"]),
        "most_seats": lambda r: (-r["AvailableStandardSeats"], r["DepartureTime"]),
    }
    return sorted((r for r in rows if r["AvailableStandardSeats"] > 0),
                  key=keys[intent], reverse=intent == "latest")


def self_test():
    tests = [
        ("我想搭最快到達的班次", "fastest"),
        ("越早出發我越喜歡", "earliest"),
        ("想要晚一點出發", "latest"),
        ("希望搭便宜一點的車", "cheapest"),
        ("我希望有更多空位", "most_seats"),
    ]
    for phrase, expected in tests:
        label, score, _ = predict(phrase)
        assert label == expected and score >= 0.20, (phrase, label, score)
        print(f"PASS: {phrase} -> {label} ({score:.3f})")
    assert predict("xyz123")[1] < 0.20
    print("PASS: unrelated input")
    print("AI classifier: 6 tests passed (local model only).")


def run_server():
    from app import app, query, result, ApiError, text_field
    from flask import request

    @app.get("/api/ai/recommend")
    def recommend():
        origin = text_field(request.args, "origin", 50).replace("臺", "台")
        destination = text_field(request.args, "destination", 50).replace("臺", "台")
        preference = text_field(request.args, "preference", 100)
        if origin == destination:
            raise ApiError("起站與迄站不得相同")
        label, similarity, example = predict(preference)
        if similarity < 0.20:
            raise ApiError("無法辨識偏好，請試試最快到達、最早出發、最晚出發、省錢或空位最多")
        day_arg = request.args.get("date")
        if day_arg:
            try:
                day = date.fromisoformat(day_arg)
            except ValueError:
                raise ApiError("date 請使用 YYYY-MM-DD 格式")
        else:
            # 課堂模擬時刻表：未指定日期時採用資料庫中該區間最早測試日期。
            day = query("""SELECT MIN(ServiceDate) AS Day
                FROM dbo.vw_TripRoutes WHERE OriginStation=? AND DestinationStation=?""",
                origin, destination)[0]["Day"]
            if day is None:
                raise ApiError("查無此起迄站班次", 404)
            day = date.fromisoformat(day)
        rows = query("""
            SELECT R.TripID, R.TrainNumber, R.ServiceDate, R.OriginStationID,
                   R.DestinationStationID, R.OriginStation, R.DestinationStation,
                   R.DepartureTime, R.ArrivalTime, R.TravelMinutes, R.StandardPrice,
                   (SELECT COUNT(*) FROM dbo.Seats S
                    WHERE S.TrainID=R.TrainID AND S.SeatClass=N'標準車廂'
                    AND NOT EXISTS (
                        SELECT 1 FROM dbo.vw_ActiveTicketRanges V
                        WHERE V.TripID=R.TripID AND V.SeatID=S.SeatID
                          AND V.StartOrder < R.EndOrder AND V.EndOrder > R.StartOrder
                    )) AS AvailableStandardSeats
            FROM dbo.vw_TripRoutes R
            WHERE R.ServiceDate=? AND R.OriginStation=? AND R.DestinationStation=?
            ORDER BY R.DepartureTime, R.TripID
        """, day, origin, destination)
        ranked = rank(rows, label)
        return result({"Model":"character n-gram + cosine 1-NN",
                       "Intent":label, "Preference":LABELS[label],
                       "Similarity":similarity, "MatchedExample":example,
                       "ServiceDate":day.isoformat(), "Recommendation":ranked[0] if ranked else None,
                       "Candidates":ranked, "Notice":"模擬時刻與票價；座位須於正式訂票時重新檢查"})

    app.run(host="127.0.0.1", port=5000, debug=False)


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        run_server()
