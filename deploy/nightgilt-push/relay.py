#!/usr/bin/env python3
"""Nightgilt's private production relay launcher and public-pin verifier."""
import argparse
import base64
import json
import os
import re
import stat
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TOPIC = "dev.estopia.free-grind.v7ZC5GS4A6N"
TEAM = "7ZC5GS4A6N"
P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff
B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b

class ConfigError(Exception):
    pass

def origin(value):
    try:
        u = urllib.parse.urlsplit(value)
        if u.scheme != "https" or not u.hostname or u.username or u.password or u.path not in ("", "/") or u.query or u.fragment or u.hostname.lower().rstrip(".") == "push.opengrind.org":
            raise ValueError()
        if not re.fullmatch(r"[A-Za-z0-9.-]+", u.hostname) or not (u.port is None or u.port == 443):
            raise ValueError()
        return "https://" + u.netloc.rstrip("/")
    except (ValueError, AttributeError):
        raise ConfigError("Expected independent HTTPS origin on port 443") from None

def point(raw):
    if len(raw) != 65 or raw[0] != 4:
        raise ConfigError("Invalid public P-256 point")
    x, y = int.from_bytes(raw[1:33], "big"), int.from_bytes(raw[33:], "big")
    if not (0 <= x < P and 0 <= y < P and (y*y - x*x*x + 3*x - B) % P == 0):
        raise ConfigError("Invalid public P-256 point")

def pins(data):
    try:
        relay, vapid = data["relayKey"], data["vapidKey"]
        if not re.fullmatch(r"04[0-9a-fA-F]{128}", relay) or not re.fullmatch(r"[A-Za-z0-9_-]{87}", vapid):
            raise ValueError()
        point(bytes.fromhex(relay))
        point(base64.urlsafe_b64decode(vapid + "="))
        return relay.lower(), vapid
    except (KeyError, TypeError, ValueError):
        raise ConfigError("Invalid relay public pins") from None

def command(env, key):
    if env.get("NIGHTGILT_APNS_TEAM") != TEAM or env.get("NIGHTGILT_APNS_TOPIC") != TOPIC or env.get("NIGHTGILT_APNS_ENV") != "production":
        raise ConfigError("Wrong Apple team, topic or environment for Nightgilt TestFlight")
    kid = env.get("NIGHTGILT_APNS_KEY_ID", "")
    if not re.fullmatch(r"[A-Z0-9]{10}", kid):
        raise ConfigError("Missing or invalid APNs Key ID")
    privacy = env.get("NIGHTGILT_PRIVACY_URL", "")
    try:
        u = urllib.parse.urlsplit(privacy)
        if u.scheme != "https" or not u.hostname or u.username or u.password or u.fragment:
            raise ValueError()
    except ValueError:
        raise ConfigError("An operator-owned HTTPS privacy policy is required") from None
    try:
        info = key.stat()
        if key.is_symlink() or not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
            raise ConfigError("APNs credential must be a protected regular file")
        if not os.access(key, os.R_OK) or info.st_size < 100:
            raise ConfigError("APNs credential unavailable")
    except OSError:
        raise ConfigError("APNs credential unavailable") from None
    return ["/usr/local/bin/nightgilt-fcm-relay", "serve", "--listen", "127.0.0.1:8080",
            "--store", "/var/lib/nightgilt-push", "--apns-key", str(key),
            "--apns-key-id", kid, "--apns-team", TEAM, "--apns-topic", TOPIC,
            "--privacy-url", privacy]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def get_json(url):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with opener.open(url, timeout=10) as response:
            raw = response.read(16385)
            if len(raw) > 16384:
                raise ValueError()
            return json.loads(raw)
    except (OSError, ValueError, urllib.error.URLError):
        raise ConfigError("Relay HTTPS request failed") from None

def verify(url, expected=None, fetch=get_json):
    url = origin(url)
    health = fetch(url + "/v1/health")
    if not isinstance(health, dict) or health.get("apnsEnvironment") != "production":
        raise ConfigError("Relay has not reported production APNs configuration")
    relay, vapid = pins(fetch(url + "/v1/keys"))
    if expected is not None and (relay, vapid) != expected:
        raise ConfigError("Relay public pins do not match the independently trusted pins")
    return {"NIGHTGILT_PUSH_URL": url, "NIGHTGILT_PUSH_RELAY_KEY": relay,
            "NIGHTGILT_PUSH_VAPID_KEY": vapid}

def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("serve")
    p = sub.add_parser("verify")
    p.add_argument("url")
    args = parser.parse_args()
    try:
        if args.action == "serve":
            directory = os.environ.get("CREDENTIALS_DIRECTORY")
            if not directory:
                raise ConfigError("systemd credential directory missing")
            argv = command(os.environ, Path(directory) / "apns_key")
            os.execv(argv[0], argv)
        else:
            expected = pins({"relayKey": os.environ.get("NIGHTGILT_PUSH_RELAY_KEY", ""),
                             "vapidKey": os.environ.get("NIGHTGILT_PUSH_VAPID_KEY", "")})
            verify(args.url, expected)
            print("PASS: HTTPS and pinned relay identity; production APNs configured, delivery untested")
    except (ConfigError, OSError) as exc:
        print("Relay validation failed: " + (str(exc) if isinstance(exc, ConfigError) else "service unavailable"), file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
