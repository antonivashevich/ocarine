"""Rehearse Compose installation, upgrade and rollback with two local images."""

import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import wave
from pathlib import Path


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def compose(*args, **kwargs):
    return subprocess.run(
        [
            "docker",
            "compose",
            "-p",
            project,
            "-f",
            "compose.yaml",
            "-f",
            str(override),
            *args,
        ],
        env=env,
        check=True,
        stdout=subprocess.PIPE,
        **kwargs,
    ).stdout


def sql(query):
    return (
        compose(
            "exec", "-T", "ocarine", "sqlite3", "-readonly", "/data/navidrome.db", query
        )
        .decode()
        .strip()
    )


def start(image, version, fresh=False):
    override.write_text(
        json.dumps(
            {
                "services": {
                    "ocarine": {
                        "image": image,
                        "environment": {
                            "ND_ENABLEINSIGHTS": "false",
                            "ND_SCANNER_SCANONSTARTUP": "true",
                            "ND_ENABLEEXTERNALSERVICES": "false",
                        },
                    }
                }
            }
        )
    )
    compose("config", "--quiet")
    compose("up", "--no-build", "--pull", "never", "-d")
    for _ in range(90):
        try:
            with urllib.request.urlopen(base + "/ping", timeout=2) as r:
                if r.status == 200:
                    break
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(1)
    else:
        raise TimeoutError("startup")
    with urllib.request.urlopen(base + "/app/", timeout=5) as r:
        check(b"<html" in r.read(), "embedded UI")
    mounts = json.loads(
        subprocess.check_output(
            [
                "docker",
                "inspect",
                "--format",
                "{{json .Mounts}}",
                compose("ps", "-q", "ocarine").decode().strip(),
            ]
        )
    )
    check(
        any(m["Destination"] == "/music" and not m["RW"] for m in mounts),
        "read-only music",
    )
    check(sql("select max(version_id) from goose_db_version") == version, "schema")
    if fresh:
        check(sql("select count(*) from user") == "0", "empty database")
    payload = json.dumps({"username": "fixture", "password": password}).encode()
    action = "createAdmin" if fresh else "login"
    req = urllib.request.Request(
        base + "/auth/" + action, payload, {"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        token = json.load(r)["token"]
    for _ in range(60):
        if sql("select count(*) from media_file where missing=0") == "2":
            break
        time.sleep(1)
    else:
        raise TimeoutError("catalog")
    check(
        sql("pragma integrity_check; pragma foreign_key_check;") == "ok",
        "database integrity",
    )
    if version == current:
        check(sql("select role from user where is_admin=1") == "owner", "owner role")
    return token


def rest(method, **params):
    query = urllib.parse.urlencode(
        {
            "u": "fixture",
            "p": password,
            "v": "1.16.1",
            "c": "drill",
            "f": "json",
            **params,
        },
        doseq=True,
    )
    with urllib.request.urlopen(
        base + "/rest/" + method + ".view?" + query, timeout=10
    ) as r:
        if method == "stream":
            return r.read()
        result = json.load(r)["subsonic-response"]
        check(result["status"] == "ok", method)
        return result


def verify():
    check(sql("select media_file_id from personal_collection") == ids[0], "collection")
    playlist = rest("getPlaylist", id=playlist_id)["playlist"]
    check([song["id"] for song in playlist["entry"]] == ids, "playlist order")
    check(rest("getSong", id=ids[1])["song"]["userRating"] == 4, "rating")
    check(rest("stream", id=ids[0], format="raw") == audio, "stream")


def run():
    global project, ids, playlist_id
    backup = root / "data.tar"
    project = "ocdrill" + secrets.token_hex(6)
    try:
        start(candidate, current, True)
        compose("down")
        start(candidate, current)
        print("clean install and restart OK", flush=True)
    finally:
        compose("down", "-v")
    project = "ocdrill" + secrets.token_hex(6)
    try:
        token = start(baseline, old, True)
        ids = sql("select id from media_file order by title desc").splitlines()
        req = urllib.request.Request(
            base + "/api/collection/" + ids[0],
            method="PUT",
            headers={"X-ND-Authorization": "Bearer " + token},
        )
        with urllib.request.urlopen(req, timeout=10) as r:
            check(r.status == 200, "save")
        rest("setRating", id=ids[1], rating=4)
        playlist_id = rest("createPlaylist", name="Drill", songId=ids)["playlist"]["id"]
        verify()
        compose("down")
        with backup.open("wb") as stream:
            stream.write(
                compose(
                    "run",
                    "--rm",
                    "--no-deps",
                    "-T",
                    "--entrypoint",
                    "tar",
                    "ocarine",
                    "-C",
                    "/data",
                    "-cf",
                    "-",
                    ".",
                )
            )
        start(candidate, current)
        for _ in range(60):
            if b"Finished scanning all libraries" in compose(
                "logs", "--no-color", "ocarine"
            ):
                break
            time.sleep(1)
        else:
            raise TimeoutError("post-upgrade scan")
        check(
            sql("select count(*) from media_file where missing=0") == "2",
            "post-scan tracks",
        )
        verify()
        check(
            sql("select reason from personal_collection_reason") == "manual",
            "retention reason",
        )
        compose("down")
        start(candidate, current)
        verify()
        print("upgrade and restart OK", flush=True)
    finally:
        compose("down", "-v")
    project = "ocdrill" + secrets.token_hex(6)
    try:
        compose(
            "run",
            "--rm",
            "--no-deps",
            "-T",
            "--entrypoint",
            "tar",
            "ocarine",
            "-C",
            "/data",
            "-xf",
            "-",
            input=backup.read_bytes(),
        )
        start(baseline, old)
        verify()
        print("rollback OK")
    finally:
        compose("down", "-v")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(
            "Usage: python3 scripts/release_drill.py BASELINE_IMAGE CANDIDATE_IMAGE"
        )
    baseline, candidate = sys.argv[1:]
    old, current = "20261223180000", "20261227170000"
    password = secrets.token_hex(16)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        override = root / "override.json"
        music = root / "music"
        music.mkdir()
        for index in (1, 2):
            path = music / f"track{index}.wav"
            with wave.open(str(path), "wb") as w:
                w.setparams((1, 2, 44100, 0, "NONE", "NONE"))
                w.writeframes(bytes(88200 * index))
        audio = path.read_bytes()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = str(sock.getsockname()[1])
        base = "http://127.0.0.1:" + port
        env = dict(os.environ, OCARINE_PORT=port, OCARINE_MUSIC_DIR=str(music))
        run()
