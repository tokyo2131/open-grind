import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";

const key =
	process.env.NIGHTGILT_LOOPBACK_E2E_KEY ?? randomBytes(32).toString("hex");
process.env.NIGHTGILT_LOOPBACK_E2E_KEY = key;
const devOrigin = "http://127.0.0.1:5195";

export default defineConfig({
	testDir: "../../e2e-live",
	testMatch: "calling-loopback.spec.ts",
	workers: 1,
	retries: 0,
	reporter: [["list"]],
	use: {
		browserName: "chromium",
		baseURL: devOrigin,
		launchOptions: {
			args: [
				"--use-fake-device-for-media-stream",
				"--use-fake-ui-for-media-stream",
				"--autoplay-policy=no-user-gesture-required",
				"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
				"--no-proxy-server",
			],
		},
	},
	webServer: [
		{
			command: "bun scripts/calling/local-room-relay.ts",
			cwd: new URL("../../", import.meta.url).pathname,
			url: "http://127.0.0.1:48152/health",
			reuseExistingServer: false,
			env: {
				NIGHTGILT_CALL_OPERATOR_KEY: key,
				NIGHTGILT_CALL_DEV_ORIGIN: devOrigin,
				NIGHTGILT_CALL_PORT: "48152",
			},
		},
		{
			command: "bun x vite dev --host 127.0.0.1 --port 5195 --strictPort",
			cwd: new URL("../../", import.meta.url).pathname,
			url: devOrigin,
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				OPEN_GRIND_DEMO: "1",
				VITE_NIGHTGILT_TEST_CALL_RELAY: "ws://127.0.0.1:48152/call",
			},
		},
	],
});
