#!/usr/bin/env python3
"""Send one harmless alert to the operator's own Nightgilt TestFlight device.
No Cloudflare session, FCM enrollment, or external credential upload required.
"""
import base64
import getpass
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
import uuid

TOPIC = "dev.estopia.free-grind.v7ZC5GS4A6N"
TEAM = "7ZC5GS4A6N"
ROOT = Path.home() / "Library/Application Support/Nightgilt Push/private"

def b64(raw):
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")

def der_to_raw(signature):
    # P-256 DER signatures have a short-form sequence length.
    if len(signature) < 8 or signature[0] != 0x30 or signature[1] != len(signature)-2:
        raise ValueError("Invalid ECDSA signature")
    pos, values = 2, []
    for _ in range(2):
        if pos+2 > len(signature) or signature[pos] != 2:
            raise ValueError("Invalid ECDSA integer")
        length = signature[pos+1]
        pos += 2
        if not 1 <= length <= 33 or pos+length > len(signature):
            raise ValueError("Invalid ECDSA integer length")
        value = signature[pos:pos+length]
        pos += length
        if value[0] & 128 or (length > 1 and value[0] == 0 and value[1] < 128):
            raise ValueError("Invalid ECDSA integer encoding")
        number = int.from_bytes(value, "big")
        if not 0 < number < 2**256:
            raise ValueError("Invalid ECDSA integer value")
        values.append(number.to_bytes(32, "big"))
    if pos != len(signature):
        raise ValueError("Trailing ECDSA data")
    return b"".join(values)

def protected(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("Unsafe local credential permissions")
    return path

def jwt(key, kid):
    def part(value):
        return b64(json.dumps(value, separators=(",", ":")).encode())
    message = part({"alg":"ES256","kid":kid}) + "." + part({"iss":TEAM,"iat":int(time.time())})
    result = subprocess.run(["/usr/bin/openssl","dgst","-sha256","-sign",str(key)], input=message.encode(), capture_output=True, check=True)
    return message+"."+b64(der_to_raw(result.stdout))

def main():
    key = protected(ROOT / "apns.p8")
    kid = protected(ROOT / "key-id").read_text().strip()
    if not re.fullmatch(r"[A-Z0-9]{10}", kid):
        raise ValueError("Invalid local key ID")
    token = getpass.getpass("Paste your own current Nightgilt device token (hidden): ").strip()
    if not re.fullmatch(r"[0-9a-fA-F]{2,512}", token) or len(token)%2:
        raise ValueError("Invalid device token format")
    if input("Send ONE test alert to your own TestFlight iPhone? Type YES: ") != "YES":
        print("No notification sent.")
        return 0
    request_id = str(uuid.uuid4())
    auth = jwt(key,kid)
    with tempfile.TemporaryDirectory(prefix="nightgilt-apns-") as scratch:
        response = str(Path(scratch) / "response.json")
        headers = [
            "authorization: bearer "+auth,
            "apns-topic: "+TOPIC,
            "apns-push-type: alert",
            "apns-priority: 10",
            "apns-expiration: 0",
            "apns-id: "+request_id,
            "content-type: application/json",
        ]
        # Secrets remain in stdin, not shell history, argv or console output.
        cfg = 'url = "https://api.push.apple.com/3/device/'+token+'"\n'
        cfg += "".join("header = "+json.dumps(h)+"\n" for h in headers)
        cfg += "data = "+json.dumps(json.dumps({"aps":{"alert":{"title":"Nightgilt","body":"Apple push test"},"sound":"default"}},separators=(",",":")))+"\n"
        result = subprocess.run(["/usr/bin/curl","--disable","--config","-","--noproxy","*","--http2","--tlsv1.2","--silent","--max-time","20","--output",response,"--write-out","%{http_code} %{http_version}"],input=cfg,text=True,capture_output=True)
        if result.returncode:
            print("Transport failed. Curl exit code:",result.returncode)
            return 1
        status, version = result.stdout.strip().split()
        print("APNs HTTP status:",status,"HTTP version:",version,"Request ID:",request_id)
        if status=="200" and version=="2":
            print("PASS: Apple accepted the alert. Confirm it appeared on your iPhone separately.")
            return 0
        try:
            reason=json.loads(Path(response).read_text()).get("reason","Unknown")
        except (OSError,ValueError,AttributeError):
            reason="Unknown"
        print("APNs reason:",reason if isinstance(reason,str) and re.fullmatch(r"[A-Za-z0-9]{1,80}",reason) else "Unknown")
        return 1

if __name__=="__main__":
    try:
        sys.exit(main())
    except (OSError,ValueError,subprocess.SubprocessError,EOFError,KeyboardInterrupt):
        print("Test stopped: local key, input, or signing unavailable. No secret details printed.",file=sys.stderr)
        sys.exit(1)
