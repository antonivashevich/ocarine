"""Loopback-only playback drill with a disposable SQLite catalog."""

import concurrent.futures
import contextlib
import json
import os
import secrets
import socket
import sqlite3
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import wave
from pathlib import Path

binary = str(Path("navidrome").resolve(strict=True))
password = secrets.token_urlsafe(20)


def process(*args):
    return subprocess.Popen(
        [binary, *args],
        cwd=root,
        env=env if args else dict(env, ND_SCANNER_ENABLED="false"),
        stdout=log,
        stderr=subprocess.STDOUT,
    )


@contextlib.contextmanager
def serve():
    server = process()
    try:
        for _ in range(200):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=1):
                    yield server
                    return
            except ConnectionRefusedError:
                time.sleep(0.1)
        raise TimeoutError("server startup")
    finally:
        server.terminate()
        server.wait(timeout=30)


def login(action, name):
    payload = json.dumps({"username": name, "password": password}).encode()
    with urllib.request.urlopen(
        urllib.request.Request(
            base + "/auth/" + action, payload, {"Content-Type": "application/json"}
        )
    ) as r:
        return json.load(r)["token"]


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def tracks():
    return dict(db.execute("select id, missing from media_file"))


def scan():
    check(process("scan", "-f").wait() == 0, "scan")


def prepare():
    folder = root / "music" / "Scan"
    folder.mkdir(parents=True)
    source = folder / "0.wav"
    with wave.open(str(source), "wb") as w:
        w.setparams((1, 2, 44100, 0, "NONE", "NONE"))
        w.writeframes(bytes(44100 * 2 * 15))
    for i in range(1, 1000):
        os.link(source, folder / f"{i}.wav")
    with serve():
        login("createAdmin", "fixture")
        for _ in range(300):
            if "Finished scanning all libraries" in (root / "log").read_text():
                break
            time.sleep(0.1)
        else:
            raise TimeoutError("post-migration scan")
    scan()
    before = tracks()
    check(len(before) == 1000 and not any(before.values()), "initial scan")
    started = time.monotonic()
    folder.parent.rename(root / "offline")
    folder.parent.mkdir()
    scan()
    check("empty_suspected_unmount" in (root / "log").read_text(), "mount guard")
    check(tracks() == before, "outage")
    folder.parent.rmdir()
    (root / "offline").rename(folder.parent)
    os.link(source, folder / "new.wav")
    scan()
    after = tracks()
    check(
        len(after) == 1001
        and before.items() <= after.items()
        and not any(after.values()),
        "recovery",
    )
    print("outage and recovery seconds", time.monotonic() - started, flush=True)
    with db:
        db.execute("""with recursive n(i) as (values(1) union all select i+1 from n where i<999)
            insert into user(id,user_name,name,password,created_at,updated_at,role)
            select 'u'||i,'u'||i,'u'||i,password,current_timestamp,current_timestamp,'user'
            from n,user where user_name='fixture'""")
        db.execute("insert into user_library select id,1 from user where role='user'")
        db.execute("""insert into album(id,name,library_id,created_at,updated_at)
                      select 'virtual','Virtual',1,created_at,updated_at from album limit 1""")
        db.execute("""insert into folder(id,library_id,path,name,parent_id,num_audio_files)
                      select 'virtual',1,'.','Virtual',id,998999 from folder where name='.'""")
        db.execute("""with recursive n(i) as (values(0) union all select i+1 from n where i<999),
            ids(x) as (select a.i*1000+b.i from n a cross join n b)
            insert into media_file(id,path,title,library_id,album_id,artist_id,folder_id,duration,created_at,updated_at,birth_time)
            select 'v'||x,'Virtual/'||x||'.wav','Track '||x,library_id,'virtual',artist_id,'virtual',15,created_at,updated_at,birth_time
            from ids cross join (select * from media_file limit 1) where x<998999""")
    check(
        db.execute("select count(*) from media_file").fetchone()[0] == 1000000,
        "catalog",
    )
    check(db.execute("select count(*) from user").fetchone()[0] == 1000, "accounts")
    print("catalog ready", flush=True)
    return list(before)[:100]


def measure(ids):
    offset = (root / "log").stat().st_size
    with serve() as server, concurrent.futures.ThreadPoolExecutor(100) as pool:
        token = login("login", "u1")
        req = urllib.request.Request(
            base + "/api/song?_start=0&_end=2",
            headers={"X-ND-Authorization": "Bearer " + token},
        )
        with urllib.request.urlopen(req) as r:
            check(len(json.load(r)) == 2, "native API")
        for stage in ("raw", "cold", "warm"):
            retries = []
            pending = set()
            peak_pending = 0
            barrier = threading.Barrier(101, timeout=30)

            def listen(pair, stage=stage, pending=pending, barrier=barrier):
                n, track = pair
                query = urllib.parse.urlencode(
                    {
                        "u": f"u{n + 1}",
                        "p": password,
                        "v": "1.16.1",
                        "c": "drill",
                        "id": track,
                        "format": "raw" if stage == "raw" else "mp3",
                        "maxBitRate": 128 if stage != "raw" else 0,
                    }
                )
                barrier.wait()
                pending.add(n)
                start = time.monotonic()
                for attempt in range(4):
                    try:
                        response = urllib.request.urlopen(
                            base + "/rest/stream.view?" + query, timeout=90
                        )
                        break
                    except urllib.error.HTTPError as error:
                        error.close()
                        if error.code != 429 or stage != "cold" or attempt == 3:
                            raise
                        delay = int(error.headers["Retry-After"])
                        check(0 < delay <= 15, "retry delay")
                        retries.append(n)
                        time.sleep(delay + n / 50)
                with response as r:
                    mime = r.headers.get_content_type()
                    check(mime.startswith("audio/"), mime)
                    first = r.read(1)
                    pending.remove(n)
                    latency = time.monotonic() - start
                    size = len(first) + len(r.read())
                    check(
                        size == 1323044
                        if stage == "raw"
                        else mime == "audio/mpeg" and 200000 < size < 300000,
                        (mime, size),
                    )
                    return latency

            jobs = [pool.submit(listen, pair) for pair in enumerate(ids)]
            peak = [0, 0, 0]
            scans = 0
            scanner = None
            try:
                while not all(job.done() for job in jobs):
                    if scanner is None or scanner.poll() is not None:
                        check(not scanner or scanner.returncode == 0, "target scan")
                        scanner = process("scan", "-f", "-t", "1:Scan")
                        scans += 1
                        if scans == 1:
                            time.sleep(0.2)
                            barrier.wait()
                    peak_pending = max(peak_pending, len(pending))
                    rows = subprocess.check_output(
                        ["ps", "-axo", "pid=,ppid=,rss=,%cpu=,comm="], text=True
                    )
                    family = {server.pid, scanner.pid}
                    processes = [row.split(None, 4) for row in rows.splitlines()]
                    for _ in range(3):
                        family.update(
                            int(p[0]) for p in processes if int(p[1]) in family
                        )
                    group = [p for p in processes if int(p[0]) in family]
                    sample = [
                        sum(int(p[2]) for p in group) // 1024,
                        sum(float(p[3]) for p in group),
                        sum("ffmpeg" in p[4] for p in group),
                    ]
                    peak = list(map(max, peak, sample))
                    time.sleep(0.04)
            finally:
                if scanner:
                    check(scanner.wait() == 0, "scan completion")
            errors = [str(j.exception()) for j in jobs if j.exception()]
            times = sorted(round(j.result() * 1000) for j in jobs if not j.exception())
            cache = [
                f.stat().st_size for f in (root / "cache").rglob("*") if f.is_file()
            ]
            print(
                stage,
                "errors",
                len(errors),
                errors[:2],
                "p50/p95/max ms",
                [times[int(len(times) * p) - 1] for p in (0.5, 0.95, 1)]
                if times
                else [],
                "429 retries",
                len(retries),
                "peak MiB/CPU%/ffmpeg",
                peak,
                "pending",
                peak_pending,
                "scans",
                scans,
                "cache files/bytes",
                len(cache),
                sum(cache),
                flush=True,
            )
            check(not errors, "playback")
            errors = [
                line
                for line in (root / "log").read_bytes()[offset:].decode().splitlines()
                if "Scan error" in line or "Finished with error" in line
            ]
            check(not errors, errors[:1])
            events = (root / "log").read_bytes()[offset:].decode()
            check("Finished scanning selected folders" in events, "selective scan")
            hits = events.count("cached=true")
            print("cache hits", hits, flush=True)
            check(hits == (100 if stage == "warm" else 0), "cache hits")
            offset = (root / "log").stat().st_size
            check(
                db.execute(
                    "select count(*) from media_file where missing=0"
                ).fetchone()[0]
                == 1000000,
                "catalog after scan",
            )


def measure_daily():
    with serve():
        token = login("login", "u1")
        req = urllib.request.Request(
            base + "/api/pulse/mix",
            b'{"mode":"daily"}',
            {"Content-Type": "application/json", "X-ND-Authorization": "Bearer " + token},
        )
        times = []
        for attempt in range(31):
            started = time.monotonic()
            with urllib.request.urlopen(req, timeout=60) as response:
                ids = [row["id"] for row in json.load(response)]
            elapsed = time.monotonic() - started
            if attempt == 0:
                check(len(set(ids)) == 24, "daily mix size")
                edition = ids
                print("first daily seconds", elapsed, flush=True)
            else:
                check(ids == edition, "daily edition changed")
                times.append(elapsed)
        print("repeat daily p95 seconds", sorted(times)[28], flush=True)


def main():
    env.update(
        ND_TRANSCODING_MAXCONCURRENT=os.getenv("OCARINE_TRANSCODES", "8"),
        ND_TRANSCODING_MAXCONCURRENTPERUSER=os.getenv("OCARINE_USER_TRANSCODES", "2"),
    )
    ids = prepare()
    measure(ids)
    measure_daily()


@contextlib.contextmanager
def isolated():
    global root, port, base, env, log, db
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        root = Path(tmp)
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        sock.close()
        base = f"http://127.0.0.1:{port}"
        env = {
            "PATH": os.environ["PATH"],
            "HOME": tmp,
            "ND_DATAFOLDER": tmp,
            "ND_CACHEFOLDER": str(root / "cache"),
            "ND_MUSICFOLDER": str(root / "music"),
            "ND_ADDRESS": "127.0.0.1",
            "ND_PORT": str(port),
            "ND_SCANNER_SCANONSTARTUP": "false",
            "ND_SCANNER_WATCHERWAIT": "0",
            "ND_ENABLEEXTERNALSERVICES": "false",
            "ND_ENABLEINSIGHTS": "false",
            "ND_ENABLEGRAVATAR": "false",
        }
        with (
            open(root / "log", "w") as log,
            contextlib.closing(sqlite3.connect(root / "navidrome.db")) as db,
        ):
            yield


if __name__ == "__main__":
    with isolated():
        main()
