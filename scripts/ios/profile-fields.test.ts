import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it.runIf(process.platform === "darwin")(
	"reads native plist dates and preserves device flags without exporting certificates",
	() => {
		const parsed = JSON.parse(
			execFileSync(
				"/usr/bin/python3",
				[resolve("scripts/ios/profile-fields.py")],
				{
					input: `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>DeveloperCertificates</key><array><data>ZGVy</data></array>
<key>ExpirationDate</key><date>2034-01-01T00:00:00Z</date>
<key>TeamIdentifier</key><array><string>TEST123456</string></array>
<key>Entitlements</key><dict><key>get-task-allow</key><false/></dict>
<key>ProvisionedDevices</key><array/>
<key>ProvisionsAllDevices</key><true/>
</dict></plist>`,
					encoding: "utf8",
				},
			),
		);
		expect(parsed).toEqual({
			ExpirationDate: "2034-01-01T00:00:00+00:00",
			TeamIdentifier: ["TEST123456"],
			Entitlements: { "get-task-allow": false },
			ProvisionedDevices: [],
			ProvisionsAllDevices: true,
		});
	},
);
