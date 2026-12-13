"""Project an Apple-decoded plist onto the fields used by the IPA verifier."""
import datetime
import json
import plistlib
import sys

profile = plistlib.loads(sys.stdin.buffer.read())
fields = (
    "ApplicationIdentifierPrefix",
    "Entitlements",
    "ExpirationDate",
    "ProvisionedDevices",
    "ProvisionsAllDevices",
    "TeamIdentifier",
)
result = {key: profile[key] for key in fields if key in profile}
date = result.get("ExpirationDate")
if isinstance(date, datetime.datetime):
    if date.tzinfo is None:
        date = date.replace(tzinfo=datetime.timezone.utc)
    result["ExpirationDate"] = date.isoformat()
json.dump(result, sys.stdout)
