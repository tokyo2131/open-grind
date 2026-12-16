"""Fixture-only tests for the build number stamped into Xcode Cloud archives."""

import json
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
import unittest


class ArchiveBuildNumber(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        root = Path(scratch.name)
        self.apple = root / "src-tauri/gen/apple"
        self.cli = root / "cli"
        cli_src = self.cli / "src/mobile/ios"
        cli_src.mkdir(parents=True)
        (cli_src / "xcode_script.rs").write_text(
            "let cli_options = read_options(MobileTarget::Ios, dirs.tauri)?;"
        )
        project = self.apple / "open-grind.xcodeproj"
        project.mkdir(parents=True)
        (project / "project.pbxproj").write_text(
            'bun tauri ios xcode-script \nshellScript = "bun \\"'
        )
        (root / "src-tauri/tauri.ios.conf.json").write_text(
            json.dumps({"bundle": {"iOS": {"bundleVersion": "12013"}}})
        )
        self.plists = [
            self.apple / "open-grind_iOS/Info.plist",
            self.apple / "NotificationService/Info.plist",
        ]
        for plist in self.plists:
            plist.parent.mkdir()
            plist.write_bytes(plistlib.dumps({"CFBundleVersion": "12008"}))

    def prepare(self, **variables):
        env = os.environ.copy()
        env.pop("CI_XCODE_CLOUD", None)
        env.pop("CI_BUILD_NUMBER", None)
        env.pop("CI_BRANCH", None)
        for name in ("NIGHTGILT_PUSH_URL", "NIGHTGILT_PUSH_RELAY_KEY", "NIGHTGILT_PUSH_VAPID_KEY"):
            env.pop(name, None)
        env.update(variables)
        return subprocess.run(
            [
                sys.executable,
                str(Path(__file__).with_name("prepare_archive.py")),
                str(self.apple),
                str(self.cli),
                "1.95.0",
            ],
            env=env,
            capture_output=True,
            text=True,
            timeout=10,
        )

    def build_numbers(self):
        return [
            plistlib.loads(plist.read_bytes())["CFBundleVersion"] for plist in self.plists
        ]

    def test_xcode_cloud_stamps_its_assigned_number_on_app_and_extension(self):
        result = self.prepare(CI_XCODE_CLOUD="TRUE", CI_BUILD_NUMBER="12017")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.build_numbers(), ["12017", "12017"])

    def test_cloud_rejects_a_missing_number_without_editing_metadata(self):
        result = self.prepare(CI_XCODE_CLOUD="TRUE")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.build_numbers(), ["12008", "12008"])

    def test_private_push_diagnostic_is_tied_to_the_internal_branch(self):
        result = self.prepare(CI_XCODE_CLOUD="TRUE", CI_BUILD_NUMBER="12019",
                              CI_BRANCH="fix/nightgilt-regression-20261215")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("NIGHTGILT_PRIVATE_PUSH_TEST=1",
                      (self.apple / "open-grind.xcodeproj/project.pbxproj").read_text())

    def test_private_push_diagnostic_is_not_enabled_on_main(self):
        result = self.prepare(CI_XCODE_CLOUD="TRUE", CI_BUILD_NUMBER="12019",
                              CI_BRANCH="main")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("NIGHTGILT_PRIVATE_PUSH_TEST",
                         (self.apple / "open-grind.xcodeproj/project.pbxproj").read_text())

    def test_partial_relay_configuration_is_rejected(self):
        result = self.prepare(NIGHTGILT_PUSH_URL="https://relay.example.net")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.build_numbers(), ["12008", "12008"])

    def test_complete_public_pins_reach_native_archive(self):
        result = self.prepare(
            NIGHTGILT_PUSH_URL="https://relay.example.net",
            NIGHTGILT_PUSH_RELAY_KEY="04" + "11" * 64,
            NIGHTGILT_PUSH_VAPID_KEY="A" * 87,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        project = (self.apple / "open-grind.xcodeproj/project.pbxproj").read_text()
        self.assertIn("NIGHTGILT_PUSH_URL=https://relay.example.net", project)
        self.assertNotIn("APNS_KEY", project)

    def test_local_fixture_keeps_the_checked_in_fallback(self):
        result = self.prepare()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.build_numbers(), ["12013", "12013"])


if __name__ == "__main__":
    unittest.main()
