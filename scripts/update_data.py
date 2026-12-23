#!/usr/bin/env python3
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone

REPO = "starling-client/starling"
API = "https://api.github.com"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "_data")
ABIS = ["arm64-v8a", "armeabi-v7a", "x86_64", "x86"]
NAMED_LANGUAGES = 4
RECENT_RELEASES = 8


def get(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json",
                                               "User-Agent": "starling-site-data"})
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def megabytes(size):
    return "%d mb" % round(size / 1000000.0)


def thousands(value):
    return "{:,}".format(int(value))


def release_date(stamp):
    when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    return "%d %s %d" % (when.day, when.strftime("%b").lower(), when.year)


def abi_for(name):
    for abi in ABIS:
        if name.endswith("-" + abi + ".apk"):
            return abi
    return None


def download_data():
    releases = [r for r in get("%s/repos/%s/releases?per_page=100" % (API, REPO)) if not r["draft"]]
    if not releases:
        raise SystemExit("no published releases found")
    latest = releases[0]
    version = latest["tag_name"].lstrip("v")
    files = {}
    for asset in latest["assets"]:
        abi = abi_for(asset["name"])
        if abi:
            files[abi] = {"url": asset["browser_download_url"], "size": megabytes(asset["size"])}
    missing = [abi for abi in ABIS if abi not in files]
    if missing:
        raise SystemExit("release %s has no asset for: %s" % (version, ", ".join(missing)))
    recent = releases[:RECENT_RELEASES]
    total = sum(asset["download_count"] for release in recent for asset in release["assets"])
    return {
        "version": version,
        "date": release_date(latest["published_at"] or latest["created_at"]),
        "total_downloads": total,
        "total_downloads_label": thousands(total),
        "releases": len(recent),
        "abis": len(files),
        "files": files,
    }


def language_data():
    counts = get("%s/repos/%s/languages" % (API, REPO))
    total = sum(counts.values())
    ordered = sorted(counts.items(), key=lambda item: item[1], reverse=True)
    head, tail = ordered[:NAMED_LANGUAGES], ordered[NAMED_LANGUAGES:]
    entries = [{"name": name, "bytes": size, "pct": "%.1f" % (size * 100.0 / total)}
               for name, size in head]
    if tail:
        other = sum(size for _, size in tail)
        entries.append({"name": "%d other languages" % len(tail), "bytes": other,
                        "pct": "%.1f" % (other * 100.0 / total)})
    read_on = datetime.now(timezone.utc).strftime("%-d %B %Y")
    return {"total_bytes": total, "total_bytes_label": thousands(total),
            "read_on": read_on, "entries": entries}


def quote(value):
    return '"%s"' % str(value).replace("\\", "\\\\").replace('"', '\\"')


def write(name, lines):
    path = os.path.join(DATA, name)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    print("wrote %s" % os.path.relpath(path, ROOT))


def main():
    if not os.path.isdir(DATA):
        raise SystemExit("no _data directory next to scripts/")
    download = download_data()
    lines = ["version: " + quote(download["version"]),
             "date: " + quote(download["date"]),
             "total_downloads: %d" % download["total_downloads"],
             "total_downloads_label: " + quote(download["total_downloads_label"]),
             "releases: %d" % download["releases"],
             "abis: %d" % download["abis"]]
    for abi in ABIS:
        entry = download["files"][abi]
        lines += ["", abi + ":", "  url: " + quote(entry["url"]), "  size: " + quote(entry["size"])]
    write("download.yml", lines)

    languages = language_data()
    lines = ["total_bytes: %d" % languages["total_bytes"],
             "total_bytes_label: " + quote(languages["total_bytes_label"]),
             "read_on: " + quote(languages["read_on"]),
             "entries:"]
    for entry in languages["entries"]:
        lines += ["  - name: " + quote(entry["name"]),
                  "    bytes: %d" % entry["bytes"],
                  "    pct: " + quote(entry["pct"])]
    write("languages.yml", lines)


if __name__ == "__main__":
    sys.exit(main())
