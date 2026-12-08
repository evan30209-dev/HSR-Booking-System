"""第 12 階段真實端對端測試：先開 llm_app.py 並設定 Gemini API key。
呼叫 Gemini 三次，依使用帳戶額度/計費；不新增或取消任何訂單。
"""
import json
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlencode

BASE = "http://127.0.0.1:5000"


def call(path, message=None):
    data = None if message is None else json.dumps(
        {"message": message}, ensure_ascii=False).encode("utf-8")
    req = Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=40) as resp:
            result = json.load(resp)
    except HTTPError as exc:
        raise AssertionError(f"HTTP {exc.code}: {exc.read().decode('utf-8', errors='replace')}") from None
    assert result["ok"] is True, result
    return result["data"]


def main():
    days = call("/api/dates")
    assert days, "資料庫沒有班次日期"
    day = days[0]["ServiceDate"]
    print("01 PASS: 原本日期 API 正常", day)
    old = call("/api/ai/recommend?" + urlencode({
        "origin": "台北", "destination": "台中", "preference": "最早出發", "date": day}))
    assert old["Recommendation"], "測試區間沒有可用班次"
    print("02 PASS: 原本 AI 推薦 API 保留")

    r = call("/api/ai/chat", f"{day} 台北到台中，我想搭最早出發的車")
    assert r["Status"] == "recommended" and r["Intent"] == "earliest", r
    assert r["ServiceDate"] == day and r["Model"].startswith("gemini"), r
    assert r["Source"] == "SQL Server", r
    assert r["Recommendation"]["TripID"] == old["Recommendation"]["TripID"], r
    print("03 PASS: 真實 Gemini 解析與 SQL 結果一致")
    print(r["Reply"])

    r = call("/api/ai/chat", "2099-01-01 從台北到台中，我想搭最早出發的車")
    assert r["Status"] == "no_service" and r["Recommendation"] is None, r
    print("04 PASS: 不存在日期不捏造班次")

    r = call("/api/ai/chat", "我想從台北搭高鐵，但還沒決定目的地")
    assert r["Status"] == "clarify" and r["Recommendation"] is None, r
    print("05 PASS: 缺少目的站要求補充")
    print("全部 5 項 LLM API 測試 PASS！")


if __name__ == "__main__":
    main()
