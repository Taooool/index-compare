import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path


MODULE_PATH = Path(__file__).parents[1] / "scripts" / "collect_data.py"
spec = importlib.util.spec_from_file_location("collect_data", MODULE_PATH)
collect_data = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collect_data)


class CollectDataTests(unittest.TestCase):
    def test_parse_csindex(self):
        result = collect_data.parse_csindex({"data": [{"tradeDate": "20240923", "close": 1000}, {"tradeDate": "20240924", "close": 1012.5}]})
        self.assertEqual(result[0]["date"], "2024-09-23")
        self.assertEqual(result[1]["close"], 1012.5)

    def test_parse_yahoo_uses_local_exchange_date(self):
        timestamp = datetime(2024, 9, 23, 20, 0, tzinfo=timezone.utc).timestamp()
        payload = {"chart": {"result": [{"timestamp": [timestamp], "indicators": {"quote": [{"close": [5700]}]}}]}}
        self.assertEqual(collect_data.parse_yahoo(payload, "Asia/Shanghai")[0]["date"], "2024-09-24")

    def test_merge_points_replaces_overlapping_rows(self):
        merged = collect_data.merge_points([{"date": "2024-01-01", "close": 1}, {"date": "2024-01-02", "close": 2}], [{"date": "2024-01-02", "close": 3}], "2024-01-02", "2024-01-02")
        self.assertEqual(merged, [{"date": "2024-01-01", "close": 1}, {"date": "2024-01-02", "close": 3}])

    def test_validate_rejects_large_jump(self):
        with self.assertRaises(collect_data.CollectionError):
            collect_data.validate_points([{"date": "2024-01-01", "close": 100}, {"date": "2024-01-02", "close": 125}], today="2024-01-03")

    def test_enrich_changes(self):
        result = collect_data.enrich_changes([{"date": "2024-01-01", "close": 100}, {"date": "2024-01-02", "close": 101}])
        self.assertEqual(result[1]["changePct"], 1.0)

    def test_write_if_changed_ignores_generation_timestamp(self):
        original_path = collect_data.DATA_PATH
        with tempfile.TemporaryDirectory() as directory:
            collect_data.DATA_PATH = Path(directory) / "market-data.json"
            first = {"schemaVersion": 1, "generatedAt": "2026-01-01T00:00:00+00:00", "status": "ok", "indices": []}
            second = {"schemaVersion": 1, "generatedAt": "2026-01-02T00:00:00+00:00", "status": "ok", "indices": []}
            self.assertTrue(collect_data.write_if_changed(first))
            self.assertFalse(collect_data.write_if_changed(second))
            self.assertEqual(json.loads(collect_data.DATA_PATH.read_text())["generatedAt"], first["generatedAt"])
        collect_data.DATA_PATH = original_path


if __name__ == "__main__":
    unittest.main()
