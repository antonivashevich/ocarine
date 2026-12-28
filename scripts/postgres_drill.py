"""Rehearse the administration upgrade and PostgreSQL transfer on an offline copy."""

import os
import sqlite3
import subprocess
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

import psycopg


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def snapshot(db):
    tables = [
        quote(name)
        for schema, name, kind, *_ in db.execute("pragma table_list")
        if schema == "main" and kind == "table" and not name.startswith("sqlite_")
    ]
    return {t: Counter(db.execute(f"select * from {t}")) for t in tables}


def transfer(db, pg, tables):
    relations = []
    for t, rows in tables.items():
        fields = []
        pk = {}
        for i, name, kind, required, _, key in db.execute(f"pragma table_info({t})"):
            values = {type(row[i]) for row in rows if row[i] is not None}
            dtype = "text"
            if bytes in values or kind.upper() == "BLOB":
                dtype = "bytea"
            elif kind.upper() in ("INTEGER", "INT", "BOOL", "BOOLEAN"):
                dtype = "bigint"
            elif kind.upper() == "REAL":
                dtype = "double precision"
            fields.append(quote(name) + " " + dtype + (" NOT NULL" if required else ""))
            if key:
                pk[key] = quote(name)
        if pk:
            fields.append("PRIMARY KEY (" + ",".join(pk[k] for k in sorted(pk)) + ")")
        pg.execute(f"CREATE TABLE {t} ({','.join(fields)})")
        with pg.cursor().copy(f"COPY {t} FROM STDIN") as writer:
            for row in rows.elements():
                writer.write_row(row)
        for _, seq, parent, child, target, *_ in db.execute(
            f"pragma foreign_key_list({t})"
        ):
            check(seq == 0, "composite foreign key")
            relations.append(
                f"ALTER TABLE {t} ADD FOREIGN KEY ({quote(child)}) REFERENCES {quote(parent)}"
                + (f"({quote(target)})" if target else "")
            )
    for statement in relations:
        pg.execute(statement)
    print(
        len(tables),
        "tables",
        len(relations),
        "foreign keys",
        sum(sum(r.values()) for r in tables.values()),
        "rows",
    )


def verify(pg, tables, order):
    check(
        pg.execute("""SELECT media_file_id FROM playlist_tracks
        WHERE playlist_id='drill-order' ORDER BY id""").fetchall()
        == order,
        "playlist order",
    )
    for t, rows in tables.items():
        check(Counter(pg.execute(f"select * from {t}")) == rows, t)
    check(
        pg.execute("select '[1,2]'::vector <-> '[4,6]'::vector").fetchone() == (5,),
        "vector",
    )


def rehearsal(db, root):
    db.execute("""INSERT INTO playlist(id,name,owner_id)
        SELECT 'drill-order','Order',id FROM user ORDER BY id LIMIT 1""")
    first, second = db.execute("SELECT id FROM media_file ORDER BY id LIMIT 2")
    order = [second, first, second]
    db.executemany(
        "INSERT INTO playlist_tracks(id,playlist_id,media_file_id) VALUES (?,'drill-order',?)",
        [(n, order[n][0]) for n in (2, 0, 1)],
    )
    tables = snapshot(db)

    def connect(name="postgres"):
        return psycopg.connect(host=str(root), dbname=name, user="drill", port=5432)

    with connect() as pg:
        pg.execute("CREATE EXTENSION vector")
        transfer(db, pg, tables)
        verify(pg, tables, order)
        pg.execute("CREATE TABLE probe(position int primary key, title text)")

    def insert(n):
        with connect() as pg:
            pg.execute("INSERT INTO probe VALUES (%s, 'Ёж 🎧')", (n,))

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(insert, reversed(range(32))))
    with connect() as pg:
        check(
            pg.execute(
                "SELECT position FROM probe WHERE title LIKE '%Ёж%' ORDER BY position"
            ).fetchall()
            == [(n,) for n in range(32)],
            "concurrent Unicode ordering",
        )
        pg.execute("drop table probe")
    run("pg_dump", "-Fc", "-f", "backup", "postgres")
    run("createdb", "restored")
    run("pg_restore", "-e", "-d", "restored", "backup")
    with connect("restored") as pg:
        verify(pg, tables, order)
    print("PostgreSQL transfer, concurrent writes, vector and restore OK")


def run(*args):
    subprocess.run(
        args,
        cwd=root,
        check=True,
        env={
            "PATH": os.environ["PATH"],
            "PGHOST": str(root),
            "PGUSER": "drill",
            "PGPORT": "5432",
            "LC_ALL": "C",
        },
        stdout=subprocess.DEVNULL,
    )


def main(source):
    path = root / "copy.db"
    with (
        closing(
            sqlite3.connect(source.resolve(strict=True).as_uri() + "?mode=ro")
        ) as src,
        closing(sqlite3.connect(path)) as db,
    ):
        src.backup(db)
        check(
            db.execute("select max(version_id) from goose_db_version").fetchone()
            == (20261227070000,),
            "expected pre-administration snapshot",
        )
        before = snapshot(db)
        up, down = (
            Path("db/migrations/20261227170000_administration.sql")
            .read_text()
            .split("-- +goose Down")
        )
        db.executescript("BEGIN;" + up)
    with closing(sqlite3.connect(path)) as db:
        check(snapshot(db) == before, "interrupted upgrade")
        db.executescript("BEGIN;" + up + "\nCOMMIT;")
        check(
            not db.execute("pragma foreign_key_check").fetchall(),
            "SQLite relationships",
        )
        run(
            "initdb",
            "-D",
            "cluster",
            "-U",
            "drill",
            "-E",
            "UTF8",
            "--no-locale",
            "--auth=trust",
        )
        run(
            "pg_ctl",
            "-D",
            "cluster",
            "-l",
            "log",
            "-o",
            f"-h '' -k '{root}' -p 5432",
            "-w",
            "start",
        )
        try:
            rehearsal(db, root)
        finally:
            run("pg_ctl", "-D", "cluster", "-m", "fast", "-w", "stop")
        db.rollback()
        db.executescript("BEGIN;" + down + "\nCOMMIT;")
        check(
            snapshot(db) == before
            and db.execute("pragma integrity_check").fetchall() == [("ok",)],
            "rollback",
        )
        print("SQLite interruption and rollback OK")


if __name__ == "__main__":
    for key in list(os.environ):
        if key.startswith("PG"):
            del os.environ[key]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        main(Path(sys.argv[1]))
