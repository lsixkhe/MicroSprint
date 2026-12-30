import sys
import types
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.modules.setdefault("ollama", types.ModuleType("ollama"))  # no model needed
import microsprint


class MicroSprintTests(unittest.TestCase):
    def test_streak_continues_from_yesterday(self):
        data = {
            "current_streak": 2,
            "last_study_date": (date.today() - timedelta(days=1)).isoformat(),
        }
        self.assertEqual(microsprint.update_streak_on_completion(data), 3)

    def test_json_inside_code_fence(self):
        self.assertEqual(microsprint.extract_json_array("```json\n[1, 2]\n```"), [1, 2])

    def test_quiz_without_answer_is_rejected(self):
        with self.assertRaises(ValueError):
            microsprint.parse_quiz(
                [{"question": "q", "options": list("wxyz"), "answer": ""}]
            )


if __name__ == "__main__":
    unittest.main()
