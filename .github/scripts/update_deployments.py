#!/usr/bin/env python3
"""Keep editor.datacontract.com on the latest released editor.

The site publishes the editor version it runs as datacontract-editor-version.json.
This script compares it with the latest datacontract-editor on npm and, when the site
is behind, redeploys it from main.

datacontract.com updates itself, see update-editor.yml in datacontract/datacontract.

Environment:
  GH_TOKEN  token that may run workflows in datacontract/datacontract-editor

Usage: update_deployments.py [--dry-run]
"""

import argparse
import json
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

PACKAGE = "datacontract-editor"
VERSION_FILE = "datacontract-editor-version.json"
REPO_ROOT = Path(__file__).resolve().parents[2]

EDITOR_SITE = "https://editor.datacontract.com"
EDITOR_REPO = "datacontract/datacontract-editor"
EDITOR_DEPLOY_WORKFLOW = "azure-static-web-apps-orange-desert-03e149203.yml"


def parse_version(version):
    return tuple(int(part) for part in version.split("."))


def fetch_json(url):
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "update-deployments"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def latest_release():
    return fetch_json(f"https://registry.npmjs.org/{PACKAGE}/latest")["version"]


def deployed_version(site):
    """The editor version a site runs, or None when the site does not publish it."""
    try:
        return fetch_json(f"{site}/{VERSION_FILE}")["version"]
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise
    except json.JSONDecodeError:
        # a single-page app may answer an unknown path with its HTML page
        return None


def is_up_to_date(deployed, latest):
    return deployed is not None and parse_version(deployed) >= parse_version(latest)


def run(command, *, dry_run=False):
    shown = " ".join(command)
    if dry_run:
        print(f"  would run: {shown}")
        return
    print(f"  running: {shown}")
    subprocess.run(command, check=True)


def update_editor_site(latest, dry_run):
    deployed = deployed_version(EDITOR_SITE)
    print(f"{EDITOR_SITE} runs {deployed or 'an unknown version'}, latest is {latest}")
    if is_up_to_date(deployed, latest):
        return True

    # the site is built from main, so a redeploy only helps when main has the release
    main_version = json.loads((REPO_ROOT / "package.json").read_text())["version"]
    if main_version != latest:
        print(f"  cannot update: main is at {main_version}, not {latest}. Did the release commit its version bump?")
        return False

    run(["gh", "workflow", "run", EDITOR_DEPLOY_WORKFLOW, "--ref", "main", "-R", EDITOR_REPO], dry_run=dry_run)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="only report what would be updated")
    args = parser.parse_args()

    return 0 if update_editor_site(latest_release(), args.dry_run) else 1


if __name__ == "__main__":
    sys.exit(main())
