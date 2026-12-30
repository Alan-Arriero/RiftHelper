import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from rifthelper.server.app import app


async def request(method, path, body=None, query=b""):
    payload = json.dumps(body).encode() if body is not None else b""
    messages = []
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": payload, "more_body": False}

    async def send(message):
        messages.append(message)

    await app({
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"},
        "http_version": "1.1", "method": method, "scheme": "http",
        "path": path, "raw_path": path.encode(), "query_string": query,
        "headers": [(b"content-type", b"application/json")],
        "client": ("127.0.0.1", 1234), "server": ("127.0.0.1", 80),
    }, receive, send)
    status = next(m["status"] for m in messages if m["type"] == "http.response.start")
    content = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
    return status, json.loads(content)


class PracticeRoutesTests(unittest.TestCase):
    def test_identity_and_score_round_trip(self):
        with tempfile.TemporaryDirectory() as temp:
            with patch.dict(os.environ, {"PRACTICE_LEADERBOARD_DB": str(Path(temp) / "scores.sqlite3")}):
                status, player = asyncio.run(request("POST", "/api/practice/leaderboard/identity", {"name": "Example", "tag": "EUW"}))
                self.assertEqual(status, 200)
                self.assertEqual(player["name"], "Example#EUW")
                result = {"player_id": player["id"], "name": player["name"], "run_id": "00000000-0000-4000-8000-000000000001", "dodges": [1] + [0] * 9}
                status, ranking = asyncio.run(request("POST", "/api/practice/leaderboard", result))
                self.assertEqual(status, 200)
                self.assertEqual(ranking["own"]["score"], 10)
                status, ranking = asyncio.run(request("GET", "/api/practice/leaderboard", query=("player_id=" + player["id"]).encode()))
                self.assertEqual(status, 200)
                self.assertEqual(ranking["top"][0]["name"], "Example#EUW")
