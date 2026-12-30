import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import UUID, uuid4

from rifthelper.services.practice_leaderboard import RiotIdentity, RunResult, add_result, get_ranking, resolve_identity


class PracticeLeaderboardTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {"PRACTICE_LEADERBOARD_DB": str(Path(self.temp.name) / "scores.sqlite3")})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.temp.cleanup()

    def test_ranking_and_duplicate_runs(self):
        for i in range(1, 13):
            result = RunResult(player_id=UUID(int=i), run_id=uuid4(), name=f"Player {i}", dodges=[i] + [0] * 9)
            add_result(result)
        own = get_ranking(UUID(int=1))
        self.assertEqual(len(own["top"]), 10)
        self.assertEqual(own["own"]["place"], 12)
        self.assertEqual(own["own"]["score"], 10)
        result = RunResult(player_id=UUID(int=1), run_id=uuid4(), name="Player 1", dodges=[0] * 9 + [1])
        add_result(result)
        repeated = add_result(result)
        self.assertEqual(repeated["own"]["score"], 92)
        account = resolve_identity(RiotIdentity(name="Player", tag="EUW"))
        same = resolve_identity(RiotIdentity(name="player", tag="euw"))
        self.assertEqual(account["id"], same["id"])
        self.assertEqual(account["name"], "Player#EUW")



if __name__ == "__main__":
    unittest.main()
