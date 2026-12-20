import importlib.util
import json
from pathlib import Path
import plistlib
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

    def test_testflight_export_is_internal_only_and_preserves_number(self):
        root = Path(__file__).resolve().parents[2]
        options = root / "src-tauri/gen/apple/ExportOptions.plist"
        config = plistlib.loads(options.read_bytes())
        self.assertIs(config.get("testFlightInternalTestingOnly"), True)
        self.assertIs(config.get("manageAppVersionAndBuildNumber"), False)

    def test_ios_plist_overlay_keeps_the_original_and_optional_icon(self):
        root = Path(__file__).resolve().parents[2] / "src-tauri"
        # Tauri merges root plist keys, replacing an entire dictionary at a
        # later input. Keeping only the primary icon in the overlay drops the
        # alternate icon from signed builds despite it being in Assets.car.
        inputs = [
            root / "gen/apple/open-grind_iOS/Info.plist",
            root / "Info.plist",
            root / "Info.ios.plist",
        ]
        merged = {}
        for path in inputs:
            merged.update(plistlib.loads(path.read_bytes()))
        presets = (
            Path(__file__).resolve().parents[2]
            / "src-tauri/src/disguise/presets.json"
        )
        disguise_icons = {
            preset["id"]: {"CFBundleIconFiles": [f"disguise-{preset['id']}"]}
            for preset in json.loads(presets.read_text())
        }
        self.assertEqual(
            merged["CFBundleIcons"],
            {
                "CFBundlePrimaryIcon": {
                    "CFBundleIconFiles": ["AppIcon60x60"],
                    "CFBundleIconName": "AppIcon",
                },
                "CFBundleAlternateIcons": {
                    "NightIndex": {"CFBundleIconName": "NightIndex"},
                    **disguise_icons,
                },
            },
        )

if __name__ == "__main__":
    unittest.main()
