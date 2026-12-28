"""Run the beta gate against a private upgrade copy and a fresh playback fixture."""

import json
import os
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import wave
from contextlib import closing
from pathlib import Path

import load_drill as lab
from load_drill import check
from playwright.sync_api import sync_playwright


def upgrade(source):
    check(
        not Path(str(source) + "-wal").exists(),
        "use a standalone offline SQLite backup",
    )
    with (
        lab.isolated(),
        closing(
            sqlite3.connect(
                source.resolve(strict=True).as_uri() + "?mode=ro&immutable=1"
            )
        ) as src,
    ):
        check(
            src.execute("SELECT max(version_id) FROM goose_db_version").fetchone()
            == (20261227070000,),
            "expected a pre-administration backup",
        )
        src.backup(lab.db)
        db = lab.db
        tables = [
            "user",
            "user_library",
            "library",
            "media_file",
            "annotation",
            "playlist",
            "playlist_tracks",
            "personal_collection",
            "personal_collection_reason",
            "pulse_play",
            "pulse_feedback",
        ]
        for _ in range(2):
            check(lab.process("artwork", "status").wait() == 0, "upgrade")
            check(
                db.execute("SELECT max(version_id) FROM goose_db_version").fetchone()
                == (20261227170000,),
                "schema version",
            )
            check(
                db.execute(
                    "SELECT count(*) FROM user WHERE role='owner' AND is_admin=1"
                ).fetchone()
                == (1,),
                "ownership",
            )
            for table in tables:
                columns = ",".join(
                    '"' + row[1] + '"'
                    for row in src.execute(f"pragma table_info({table})")
                )
                query = f"SELECT {columns} FROM {table} ORDER BY {columns}"
                check(list(src.execute(query)) == list(db.execute(query)), table)
            check(
                db.execute("pragma integrity_check").fetchall() == [("ok",)],
                "integrity",
            )
            check(
                not db.execute("pragma foreign_key_check").fetchall(), "relationships"
            )
        print("upgrade OK", len(tables), "tables")


def api_checks():
    token = lab.login("login", "listener")

    def request(path, status, method="GET", auth=True):
        headers = {"X-ND-Authorization": "Bearer " + token} if auth else {}
        req = urllib.request.Request(lab.base + path, headers=headers, method=method)
        try:
            response = urllib.request.urlopen(req, timeout=10)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            check(
                response.status == status, (path.split("?")[0], response.status, status)
            )
            return response.read()

    sessions = "/api/security/sessions"
    request(sessions, 401, auth=False)
    request("/api/admin/overview", 403)
    current = [s for s in json.loads(request(sessions, 200)) if s["current"]]
    check(len(current) == 1, "session")
    request(sessions + "/" + current[0]["id"], 200, "DELETE")
    request(sessions, 401)
    for endpoint in ("ping", "getMusicFolders", "search3"):
        query = urllib.parse.urlencode(
            {
                "u": "listener",
                "p": lab.password,
                "c": "beta",
                "f": "json",
                "v": "1.16.1",
                "query": "Alpha",
            }
        )
        result = json.loads(
            request("/rest/" + endpoint + ".view?" + query, 200, auth=False)
        )["subsonic-response"]
        check(result["status"] == "ok", endpoint)
        if endpoint == "search3":
            check(result["searchResult3"]["song"][0]["title"] == "Alpha", "search")
            track = result["searchResult3"]["song"][0]["id"]
            stream = urllib.request.Request(
                lab.base
                + "/rest/stream.view?"
                + query
                + "&format=raw&id="
                + urllib.parse.quote(track),
                headers={"Range": "bytes=0-43"},
            )
            with urllib.request.urlopen(stream, timeout=10) as r:
                check(
                    r.status == 206
                    and r.read()
                    == (lab.root / "music" / "Alpha.wav").read_bytes()[:44],
                    "Subsonic range",
                )
    print("session, permissions and Subsonic OK")


def browser():
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(executable_path=os.getenv("BETA_CHROMIUM"))
        page = chrome.new_page(locale="en-US")
        page.set_default_timeout(10000)
        page.goto(lab.base + "/app/")
        page.locator("input[name=username]").fill("listener")
        page.keyboard.press("Enter")
        page.locator("input[type=password]").fill(lab.password)
        page.keyboard.press("Enter")
        page.wait_for_url("**/#/")
        page.goto(lab.base + "/app/#/song")
        play = page.get_by_role("button", name="Play Alpha", exact=True)
        play.wait_for()
        page.add_script_tag(path="ui/node_modules/axe-core/axe.min.js")
        violations = page.evaluate(
            """async()=> (await axe.run()).violations.map(v=>[v.id,v.impact,v.nodes.length,v.nodes[0].target,v.nodes[0].failureSummary])"""
        )
        print("axe violations", violations)
        check(not violations, "song accessibility")
        start = time.monotonic()
        play.press("Enter")
        page.wait_for_function(
            "() => Array.from(document.querySelectorAll('audio')).some(a=>!a.paused && a.currentTime>0)"
        )
        print("keyboard playback ms", round(1000 * (time.monotonic() - start)))
        page.get_by_role("button", name="Pause", exact=True).first.click()
        page.wait_for_function(
            "() => Array.from(document.querySelectorAll('audio')).every(a=>a.paused)"
        )
        page.get_by_role("button", name="Play", exact=True).first.click()
        page.wait_for_function(
            "() => Array.from(document.querySelectorAll('audio')).some(a=>!a.paused && a.currentTime>0.3)"
        )
        row = page.get_by_role("row").filter(
            has=page.get_by_role("button", name="Play Beta", exact=True)
        )
        row.hover()
        row.get_by_role("button", name="Open menu", exact=True).click()
        page.get_by_role("menuitem", name="Play Next", exact=True).click()
        page.goto(lab.base + "/app/#/collection")
        page.wait_for_function(
            "() => Array.from(document.querySelectorAll('audio')).some(a=>!a.paused && a.currentTime>1)"
        )
        first_url = page.evaluate(
            "() => Array.from(document.querySelectorAll('audio')).find(a=>!a.paused).currentSrc"
        )
        page.get_by_role("button", name="Next", exact=True).first.click()
        page.wait_for_function(
            "src => Array.from(document.querySelectorAll('audio')).some(a=>!a.paused && a.currentTime>0 && a.currentSrc!==src)",
            arg=first_url,
        )
        chrome.close()
        print("queue and navigation OK")


def playback():
    folder = lab.root / "music"
    folder.mkdir()
    for title in ("Alpha", "Beta"):
        with wave.open(str(folder / (title + ".wav")), "wb") as w:
            w.setparams((1, 2, 44100, 0, "NONE", "NONE"))
            w.writeframes(bytes(44100 * 2 * 30))
    with lab.serve():
        lab.login("createAdmin", "fixture")
        for _ in range(100):
            if "Finished scanning all libraries" in (lab.root / "log").read_text():
                break
            time.sleep(0.1)
    check(len(lab.tracks()) == 2, "tracks")
    with lab.db:
        lab.db.execute(
            "insert into user(id,user_name,name,password,created_at,updated_at,role) select 'listener','listener','Listener',password,current_timestamp,current_timestamp,'user' from user"
        )
        lab.db.execute("insert into user_library values ('listener',1)")
    with lab.serve():
        api_checks()
        browser()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/beta_drill.py OFFLINE_BACKUP")
    upgrade(Path(sys.argv[1]))
    with lab.isolated():
        playback()
