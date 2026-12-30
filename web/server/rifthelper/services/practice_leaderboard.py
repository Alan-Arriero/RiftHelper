import os
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from typing import Annotated
from uuid import UUID, NAMESPACE_URL, uuid5

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from rifthelper import config

router = APIRouter(prefix="/api/practice/leaderboard")
POINTS = (10, 14, 19, 25, 32, 40, 49, 59, 70, 82)
Count = Annotated[int, Field(ge=0, le=100000)]


class RiotIdentity(BaseModel):
    name: str = Field(min_length=1, max_length=32)
    tag: str = Field(min_length=1, max_length=16)


class RunResult(BaseModel):
    player_id: UUID
    run_id: UUID
    name: str = Field(min_length=1, max_length=49)
    dodges: list[Count] = Field(min_length=10, max_length=10)


def database():
    path = Path(os.getenv("PRACTICE_LEADERBOARD_DB", str(config.BASE_DIR / "practice_leaderboard.sqlite3")))
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE IF NOT EXISTS players (player_id TEXT PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, updated_at INTEGER NOT NULL)")
    conn.execute("CREATE TABLE IF NOT EXISTS runs (run_id TEXT PRIMARY KEY, player_id TEXT NOT NULL, points INTEGER NOT NULL)")
    return conn


def ranking(conn, player_id=None):
    query = "WITH ranked AS (SELECT player_id, name, score, ROW_NUMBER() OVER (ORDER BY score DESC, updated_at ASC, player_id ASC) AS place FROM players) "
    top = conn.execute(query + "SELECT name, score, place FROM ranked ORDER BY place LIMIT 10").fetchall()
    own = conn.execute(query + "SELECT name, score, place FROM ranked WHERE player_id = ?", (str(player_id),)).fetchone() if player_id else None
    return {"top": [dict(row) for row in top], "own": dict(own) if own else None}


@router.get("")
def get_ranking(player_id: UUID | None = None):
    with closing(database()) as conn:
        return ranking(conn, player_id)


@router.post("/identity")
def resolve_identity(result: RiotIdentity):
    name, tag = result.name.strip(), result.tag.strip()
    if not name or not tag or "#" in name or "#" in tag or not (name + tag).isprintable():
        raise HTTPException(status_code=422, detail="Invalid Riot ID.")
    player_id = uuid5(NAMESPACE_URL, "rifthelper-practice:" + name.casefold() + "#" + tag.casefold())
    return {"id": str(player_id), "name": name + "#" + tag}


@router.post("")
def add_result(result: RunResult):
    name = " ".join(result.name.split())
    if not name or not name.isprintable():
        raise HTTPException(status_code=422, detail="Invalid player name.")
    points = sum(count * weight for count, weight in zip(result.dodges, POINTS))
    if not points:
        raise HTTPException(status_code=422, detail="A run needs at least one dodge.")
    with closing(database()) as conn:
        with conn:
            inserted = conn.execute(
                "INSERT OR IGNORE INTO runs (run_id, player_id, points) VALUES (?, ?, ?)",
                (str(result.run_id), str(result.player_id), points),
            ).rowcount
            if inserted:
                conn.execute(
                    "INSERT INTO players (player_id, name, score, updated_at) VALUES (?, ?, ?, ?) "
                    "ON CONFLICT(player_id) DO UPDATE SET name=excluded.name, score=players.score+excluded.score, updated_at=excluded.updated_at",
                    (str(result.player_id), name, points, time.time_ns()),
                )
        return ranking(conn, result.player_id)
