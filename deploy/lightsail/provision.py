"""Run from a clean checkout in AWS CloudShell. Default operation is read-only."""
import argparse
from pathlib import Path
import re
import shlex
import subprocess
import time

REGIONS = ("ap-southeast-2", "ap-northeast-2")
NAME = "dreamers-stage-tcg"
IP_NAME = NAME + "-ip"
ROOT = Path(__file__).resolve().parents[2]
PORTS = [
    dict(protocol="tcp", fromPort=22, toPort=22, cidrListAliases=["lightsail-connect"], cidrs=[]),
    *[dict(protocol="tcp", fromPort=p, toPort=p, cidrs=["0.0.0.0/0"]) for p in (80, 443)],
]


def items(method, key):
    page = method()
    while True:
        yield from page[key]
        if not page.get("nextPageToken"):
            return
        page = method(pageToken=page["nextPageToken"])


def plan(client):
    instances = list(items(client.get_instances, "instances"))
    print(client.meta.region_name, "instances:", [i["name"] for i in instances])
    if any(i["name"] == NAME for i in instances):
        raise RuntimeError("Instance exists. No resources changed.")
    if any(i["name"] == IP_NAME for i in items(client.get_static_ips, "staticIps")):
        raise RuntimeError("Static IP name in use. No resources changed.")
    bundle = next((b for b in items(client.get_bundles, "bundles")
                   if b["isActive"] and b["price"] == 7 and b["ramSizeInGb"] == 1
                   and b["diskSizeInGb"] >= 40 and b.get("publicIpv4AddressCount", 0) >= 1
                   and "LINUX_UNIX" in b["supportedPlatforms"]), None)
    if not bundle:
        raise RuntimeError("No matching $7 IPv4 Linux plan. No resources changed.")
    image = next(b for b in items(client.get_blueprints, "blueprints")
                 if b["isActive"] and b["blueprintId"] == "ubuntu_24_04")
    zones = next(r["availabilityZones"] for r in client.get_regions(includeAvailabilityZones=True)["regions"]
                 if r["name"] == client.meta.region_name)
    zone = next(z["zoneName"] for z in zones if z["state"] == "available")
    return dict(instanceNames=[NAME], availabilityZone=zone, bundleId=bundle["bundleId"],
                blueprintId=image["blueprintId"], ipAddressType="ipv4")


def wait_for(check):
    for _ in range(90):
        result = check()
        if result:
            return result
        time.sleep(4)
    raise TimeoutError("Check the Lightsail console before retrying.")


def launch_script(settings, source):
    # Lightsail prepends a /bin/sh script, so a second shebang has no effect.
    exports = "".join(f"{k}={shlex.quote(v)}\n" for k, v in settings.items())
    return "#!/bin/sh\n/bin/bash <<'DREAMERS_INSTALL' || exit $?\n" + exports + source + "\nDREAMERS_INSTALL\n"


def provision(client, config, sender, revision):
    if not re.fullmatch(r"[A-Za-z0-9.]+@gmail\.com", sender) or not re.fullmatch("[a-f0-9]{40}", revision):
        raise ValueError("Check sender and revision")
    source = (ROOT / "deploy/lightsail/install").read_text()
    client.allocate_static_ip(staticIpName=IP_NAME)
    try:
        ip = wait_for(lambda: client.get_static_ip(staticIpName=IP_NAME)["staticIp"].get("ipAddress"))
        settings = dict(STAGE_IP=ip, STAGE_REV=revision, STAGE_SENDER=sender)
        data = launch_script(settings, source)
        client.create_instances(**config, userData=data)
        instance = lambda: client.get_instance(instanceName=NAME)["instance"]
        wait_for(lambda: instance()["state"]["name"] == "running")
        client.put_instance_public_ports(instanceName=NAME, portInfos=PORTS)
        client.attach_static_ip(staticIpName=IP_NAME, instanceName=NAME)
        wait_for(lambda: instance().get("isStaticIp") and instance()["publicIpAddress"] == ip)
    except Exception:
        # Never destroy a partially created server or release an address automatically.
        print("Check instance and IP in Lightsail. An unattached static IP or server can incur charges.")
        raise
    print(f"Provisioned {NAME}. Allow cloud-init to finish. Verify https://{ip}/healthz")
    print("In Lightsail SSH, run sudo dreamers-configure admin and sudo dreamers-configure gmail")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Create one paid $7/month instance")
    parser.add_argument("--region", choices=REGIONS, required=True)
    parser.add_argument("--daily-snapshots", action="store_true", help="Enable billable daily snapshots at 19:00 UTC")
    args = parser.parse_args()
    import boto3
    api = boto3.client("lightsail", region_name=args.region)
    config = plan(api)
    if args.daily_snapshots:
        config["addOns"] = [{"addOnType": "AutoSnapshot", "autoSnapshotAddOnRequest": {"snapshotTimeOfDay": "19:00"}}]
    print(config)
    if args.apply:
        if subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT):
            raise RuntimeError("Use a clean checkout.")
        sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        remote = subprocess.check_output(
            ["git", "ls-remote", "--exit-code", "https://github.com/kureum/Stellive_TCG_Web.git",
             "refs/heads/feature/player-memory"], text=True).split()[0]
        if sha != remote:
            raise RuntimeError("Deploy only the published feature/player-memory tip.")
        provision(api, config, input("Sender Gmail address: ").strip(), sha)
