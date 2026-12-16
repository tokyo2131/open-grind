import base64
import tempfile
import unittest
from pathlib import Path
from relay import ConfigError, TEAM, TOPIC, command, origin, pins, verify

RELAY = "046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5"
VAPID = base64.urlsafe_b64encode(bytes.fromhex(RELAY)).decode().rstrip("=")
KEYS = {"relayKey": RELAY, "vapidKey": VAPID}

class RelayTest(unittest.TestCase):
    def test_origin(self):
        self.assertEqual(origin("https://relay.example.net/"), "https://relay.example.net")
        for bad in ("http://relay.example.net", "https://push.opengrind.org", "https://u@relay.example.net", "https://relay.example.net/x", "https://relay.example.net/?x=1", "https://relay.example.net:8080"):
            with self.assertRaises(ConfigError):
                origin(bad)

    def test_pins(self):
        self.assertEqual(pins(KEYS), (RELAY, VAPID))
        for bad in ({}, {**KEYS, "relayKey": "04"+"00"*64}, {**KEYS, "vapidKey": "bad"}):
            with self.assertRaises(ConfigError):
                pins(bad)

    def test_production_and_matching_pins(self):
        def fake(url):
            return {"apnsEnvironment": "production"} if url.endswith("/health") else KEYS
        self.assertEqual(verify("https://relay.example.net", (RELAY, VAPID), fake)["NIGHTGILT_PUSH_URL"], "https://relay.example.net")
        with self.assertRaises(ConfigError):
            verify("https://relay.example.net", ("other", VAPID), fake)
        with self.assertRaises(ConfigError):
            verify("https://relay.example.net", fetch=lambda _: {"apnsEnvironment": "sandbox"})

    def test_launch_configuration(self):
        env = {"NIGHTGILT_APNS_TEAM": TEAM, "NIGHTGILT_APNS_TOPIC": TOPIC, "NIGHTGILT_APNS_ENV": "production", "NIGHTGILT_APNS_KEY_ID": "TESTKEY123", "NIGHTGILT_PRIVACY_URL": "https://relay.example.net/privacy"}
        with tempfile.TemporaryDirectory() as tmp:
            key = Path(tmp) / "fake.p8"
            key.write_bytes(b"x"*120)
            key.chmod(0o600)
            argv = command(env, key)
            self.assertIn(TOPIC, argv)
            self.assertNotIn("--apns-sandbox", argv)
            for field, value in (("NIGHTGILT_APNS_TEAM","WRONG"),("NIGHTGILT_APNS_TOPIC","wrong"),("NIGHTGILT_APNS_ENV","sandbox"),("NIGHTGILT_APNS_KEY_ID",""),("NIGHTGILT_PRIVACY_URL","http://example.net")):
                with self.assertRaises(ConfigError):
                    command({**env, field:value}, key)
            key.chmod(0o644)
            with self.assertRaises(ConfigError):
                command(env, key)

if __name__ == "__main__":
    unittest.main()
