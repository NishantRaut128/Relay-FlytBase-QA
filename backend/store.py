import hashlib
import json
import math
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager

from fastapi import HTTPException

from .simulator import TrainingSimulator, offset
from .flytbase_adapter import FlytBaseSimulator

simulator = (
    FlytBaseSimulator()
    if os.getenv("RELAY_SIMULATOR") == "flytbase"
    else TrainingSimulator()
)

def now():
    return int(time.time() * 1000)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def require(ok, detail="Access denied", status=403):
    if not ok:
        raise HTTPException(status, detail)


@contextmanager
def transaction():
    db = sqlite3.connect(os.getenv("RELAY_DB", "relay.sqlite"), timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            yield db
    finally:
        db.close()


def initialize():
    with transaction() as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY,title TEXT,center TEXT,demo INTEGER,start INTEGER,end INTEGER,paused INTEGER DEFAULT 0,tick INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS access(id INTEGER PRIMARY KEY,room INTEGER,key TEXT UNIQUE,role TEXT,name TEXT,team TEXT,seen INTEGER,online INTEGER DEFAULT 1,gone INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS membership ON access(room);
        CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,room INTEGER,at INTEGER,actor INTEGER,kind TEXT,data TEXT,nonce TEXT, UNIQUE(actor,nonce));
        CREATE INDEX IF NOT EXISTS stream ON events(room,id);
        CREATE TABLE IF NOT EXISTS photos(id INTEGER PRIMARY KEY,data TEXT);
        CREATE TRIGGER IF NOT EXISTS keep_photo BEFORE DELETE ON photos BEGIN SELECT RAISE(ABORT,'immutable'); END;
        CREATE TRIGGER IF NOT EXISTS freeze_photo BEFORE UPDATE ON photos BEGIN SELECT RAISE(ABORT,'immutable'); END;
        CREATE TRIGGER IF NOT EXISTS photo_scope BEFORE INSERT ON photos WHEN NOT EXISTS(
            SELECT 1 FROM events JOIN rooms ON rooms.id=events.room WHERE events.id=NEW.id AND rooms.end IS NULL AND json_extract(events.data,'$.photo')=1
        ) BEGIN SELECT RAISE(ABORT,'invalid photo'); END;
        CREATE TRIGGER IF NOT EXISTS immutable BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'immutable'); END;
        CREATE TRIGGER IF NOT EXISTS retain BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'immutable'); END;
        CREATE TRIGGER IF NOT EXISTS sealed BEFORE INSERT ON events WHEN (SELECT end FROM rooms WHERE id=NEW.room) IS NOT NULL BEGIN SELECT RAISE(ABORT,'closed'); END;
        CREATE TRIGGER IF NOT EXISTS permanent BEFORE UPDATE ON rooms WHEN OLD.end IS NOT NULL BEGIN SELECT RAISE(ABORT,'closed'); END;
        """)


def log(db, r, actor, kind, data=None, nonce=None, at=None):
    return db.execute(
        "INSERT INTO events(room,at,actor,kind,data,nonce) VALUES(?,?,?,?,?,?)",
        (r, at or now(), actor, kind, json.dumps(data or {}), nonce),
    ).lastrowid


def grant(db, r, role, name="", team="", at=None):
    key = secrets.token_urlsafe(32)
    uid = db.execute(
        "INSERT INTO access(room,key,role,name,team,seen) VALUES(?,?,?,?,?,?)",
        (r, digest(key), role, name, team, now()),
    ).lastrowid
    if name:
        log(db, r, uid, "joined", {"name": name, "team": team, "role": role}, at=at)
    return uid, key


def authorize(db, auth, roles):
    require(auth.startswith("Bearer "))
    user = db.execute(
        "SELECT * FROM access WHERE key=? AND gone=0",
        (digest(auth.removeprefix("Bearer ")),),
    ).fetchone()
    require(user and user["role"] in roles)
    room = db.execute("SELECT * FROM rooms WHERE id=?", (user["room"],)).fetchone()
    if room["end"]:
        require(user["role"] in ("owner", "review"), "Incident closed", 410)
    else:
        require(user["role"] != "review")
    return user, room


def unpack(row):
    return {
        **{k: row[k] for k in ("id", "at", "actor", "kind")},
        **json.loads(row["data"]),
    }


def visible(e, u):
    return not e.get("to") or u["role"] == "review" or u["id"] in [e["actor"], *e["to"]]


def seed(db, r, owner, center, start):
    crew = [
        ("Maya Chen", "Fire command", -83, 65),
        ("James Park", "Drone pilot", 182, -48),
        ("Sarah Davis", "Medical", 133, 150),
        ("Noah Singh", "Security", -197, -12),
        ("Alex Ford", "Fire crew", 37, -135),
    ]
    ids = []
    for i, (name, team, x, y) in enumerate(crew):
        uid, _ = grant(db, r, "simulation", name, team, start + 10000 * (i + 1))
        ids.append(uid)
        log(
            db,
            r,
            uid,
            "position",
            {"points": [offset(center, x, y)]},
            at=start + 10000 * (i + 1),
        )
    log(
        db,
        r,
        ids[0],
        "message",
        {"text": "All units on site. Establishing a perimeter around Warehouse 3."},
        at=start + 70000,
    )
    log(
        db,
        r,
        ids[1],
        "message",
        {"text": "Atlas 01 is overhead. Heavy smoke visible on the north side."},
        at=start + 172000,
    )
    log(
        db,
        r,
        ids[0],
        "area",
        {
            "text": "Exclusion zone",
            "points": [
                offset(center, x, y)
                for x, y in [(-106, -65), (60, -92), (109, 34), (-57, 68)]
            ],
        },
        at=start + 230000,
    )
    log(
        db,
        r,
        ids[2],
        "pin",
        {"text": "Medical staging", "points": [offset(center, 181, 115)]},
        at=start + 300000,
    )
    log(
        db,
        r,
        ids[3],
        "message",
        {"text": "East gate secured. Access is clear for emergency vehicles."},
        at=start + 372000,
    )
    log(
        db,
        r,
        ids[0],
        "message",
        {
            "text": "Keep clear of the tank farm until the utility crew arrives.",
            "urgent": True,
        },
        at=start + 430000,
    )


def active_faults(db, r):
    faults: dict[str, set[str]] = {}
    for row in db.execute(
        "SELECT data FROM events WHERE room=? AND kind='fault' ORDER BY id", (r,)
    ).fetchall():
        data = json.loads(row["data"])
        target = data.get("target")
        scope = data.get("scope")
        if not target or not scope:
            continue
        if scope == "clear":
            faults[target] = set()
        else:
            faults.setdefault(target, set()).add(scope)
    return faults


def tick(db, room):
    r = room["id"]
    t = now()
    for row in db.execute(
        "SELECT id FROM access WHERE room=? AND role IN ('owner','member') AND online=1 AND gone=0 AND seen<?",
        (r, t - 16000),
    ).fetchall():
        log(db, r, row["id"], "disconnected")
        db.execute("UPDATE access SET online=0 WHERE id=?", (row["id"],))
    if room["paused"] or t - room["tick"] < 3000:
        return
    prev_row = db.execute(
        "SELECT at, data FROM events WHERE room=? AND kind='sample' ORDER BY id DESC LIMIT 1",
        (r,),
    ).fetchone()
    prev_at = prev_row["at"] if prev_row else t
    prev_by_id = (
        {d["id"]: d for d in json.loads(prev_row["data"]).get("drones", [])}
        if prev_row
        else {}
    )
    faults = active_faults(db, r)
    db.execute("UPDATE rooms SET tick=? WHERE id=?", (t, r))
    center = json.loads(room["center"])
    seconds = (t - room["start"]) // 1000
    raw_drones = simulator.sample(center, seconds)
    enriched = []
    for d in raw_drones:
        df = faults.get(d["id"], set())
        prev = prev_by_id.get(d["id"])
        if "disconnect" in df and prev:
            item = {
                **prev,
                "state": "Link lost",
                "linkLost": True,
                "frameAt": prev.get("frameAt", prev_at),
                "telemetryAt": prev.get("telemetryAt", prev_at),
                "positionAt": prev.get("positionAt", prev_at),
            }
            enriched.append(item)
            continue
        item = {**d, "linkLost": d.get("linkLost", False)}
        if "video" in df and prev:
            item["frame"] = prev["frame"]
            item["frameAt"] = prev.get("frameAt", prev_at)
        else:
            item["frameAt"] = t
        if "telemetry" in df and prev:
            item["fields"] = prev["fields"]
            item["point"] = prev["point"]
            item["heading"] = prev["heading"]
            item["warnings"] = prev["warnings"]
            item["telemetryAt"] = prev.get("telemetryAt", prev_at)
            item["positionAt"] = prev.get("positionAt", prev_at)
        else:
            item["telemetryAt"] = d.get("telemetryAt", t)
            item["positionAt"] = d.get("positionAt", t)
        enriched.append(item)
    log(db, r, 0, "sample", {"drones": enriched}, at=t)
    if room["demo"]:
        for row in db.execute(
            "SELECT id, name FROM access WHERE role='simulation' AND room=?", (r,)
        ).fetchall():
            pos = db.execute(
                "SELECT at, data FROM events WHERE room=? AND actor=? AND kind='position' ORDER BY id DESC LIMIT 1",
                (r, row["id"]),
            ).fetchone()
            if not pos or t - pos["at"] < 4500:
                continue
            if row["name"] == "Alex Ford":
                dx = 8 * math.sin(seconds / 25)
                log(
                    db,
                    r,
                    row["id"],
                    "position",
                    {"points": [offset(center, 37 + dx, -135)]},
                    at=t,
                )
            else:
                log(db, r, row["id"], "position", json.loads(pos["data"]), at=t)
