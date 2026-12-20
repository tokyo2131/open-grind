import importlib.util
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

    def test_ios_plist_overlay_preserves_all_registered_icons(self):
        repo = Path(__file__).resolve().parents[2]
        root = repo / "src-tauri"
        ios = root / "gen/apple"
        # Tauri replaces the entire dictionary when a later plist supplies
        # the same root key. The final overlay must keep the full app map.
        inputs = [
            ios / "open-grind_iOS/Info.plist",
            root / "Info.plist",
            root / "Info.ios.plist",
        ]
        base, common, overlay = (
            plistlib.loads(path.read_bytes()) for path in inputs
        )
        merged = base | common | overlay
        # Also require the final overlay to declare the map explicitly, so it
        # does not depend on incidental icon keys generated during a build.
        icons = overlay["CFBundleIcons"]
        self.assertEqual(merged["CFBundleIcons"], base["CFBundleIcons"])
        self.assertEqual(
            icons["CFBundlePrimaryIcon"],
            {
                "CFBundleIconFiles": ["AppIcon60x60"],
                "CFBundleIconName": "AppIcon",
            },
        )
        alternates = icons["CFBundleAlternateIcons"]
        self.assertEqual(
            alternates["NightIndex"], {"CFBundleIconName": "NightIndex"}
        )

        # Verify each declared raw icon is a real 2x/3x source resource and is
        # included in the actual Xcode resource build phase, not only listed
        # in the plist. Derive the expected set from the tracked PNG sources.
        assets = ios / "DisguiseIcons"
        project = (ios / "open-grind.xcodeproj/project.pbxproj").read_text()
        resources = project.split("/* Begin PBXResourcesBuildPhase section */", 1)[1].split(
            "/* End PBXResourcesBuildPhase section */", 1
        )[0]
        self.assertTrue((ios / "AppIcon/AppIcon60x60@2x.png").is_file())
        self.assertTrue((ios / "AppIcon/Assets.car").is_file())
        self.assertTrue(
            (repo / "contrib/logo/ios/AppIcon.xcassets/NightIndex.appiconset/NightIndex.png").is_file()
        )
        scales = {
            scale: {
                path.name.removeprefix("disguise-").removesuffix(f"@{scale}x.png")
                for path in assets.glob(f"disguise-*@{scale}x.png")
            }
            for scale in (2, 3)
        }
        self.assertTrue(scales[2], "No alternate icon resources were found")
        self.assertEqual(scales[2], scales[3])
        self.assertEqual(set(alternates), {"NightIndex"} | scales[2])
        for name in sorted(scales[2]):
            with self.subTest(icon=name):
                stem = f"disguise-{name}"
                self.assertEqual(
                    alternates[name], {"CFBundleIconFiles": [stem]}
                )
                for scale in (2, 3):
                    filename = f"{stem}@{scale}x.png"
                    self.assertTrue(
                        (assets / filename).read_bytes().startswith(b"\x89PNG\r\n\x1a\n"),
                        filename,
                    )
                    self.assertIn(f"/* {filename} in Resources */", resources)


if __name__ == "__main__":
    unittest.main()
