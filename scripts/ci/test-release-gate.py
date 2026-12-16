import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("gate", Path(__file__).with_name("release-gate.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

class ReleaseGateTests(unittest.TestCase):
    def test_all_jobs_required(self):
        jobs = [dict(name=name, id=i, status="completed", conclusion="success")
                for i, name in enumerate(sorted(gate.REQUIRED))]
        self.assertEqual(gate.state(jobs), "success")
        self.assertEqual(gate.state(jobs[:-1]), "pending")
        for status in ("failure", "cancelled", "skipped", "timed_out"):
            bad = dict(jobs[0], id=100, conclusion=status)
            self.assertNotEqual(gate.state(jobs+[bad]), "success")
        self.assertEqual(gate.state(jobs+[dict(jobs[0], id=100, status="in_progress", conclusion=None)]), "pending")
        self.assertEqual(gate.state(jobs+[dict(jobs[0], id=100, conclusion="failure"), dict(jobs[0], id=101)]), "success")

if __name__ == "__main__":
    unittest.main()
