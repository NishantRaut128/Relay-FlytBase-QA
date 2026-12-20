import asyncio
import json
import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, Header, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .models import Action, Input, Start
from .store import (
    simulator,
    authorize,
    grant,
    initialize,
    log,
    now,
    require,
    seed,
    tick,
    transaction,
    unpack,
    visible,
)


def maintain():
    with transaction() as db:
        for room in db.execute(
            "SELECT * FROM rooms WHERE end IS NULL AND EXISTS(SELECT 1 FROM access WHERE room=rooms.id AND role IN ('member','owner') AND online AND NOT gone)"
        ).fetchall():
            tick(db, room)


async def worker():
    while True:
        await asyncio.sleep(1)
        try:
            await asyncio.to_thread(maintain)
        except Exception:
            logging.getLogger(__name__).exception(
                "Simulator update failed. Retrying next tick."
            )


@asynccontextmanager
async def lifespan(app):
    initialize()

    if hasattr(simulator, "start"):
        simulator.start()

    task = asyncio.create_task(worker())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GZipMiddleware, minimum_size=900)
limits = defaultdict(deque)


@app.middleware("http")
async def protect(req: Request, call_next):
    if req.method == "POST":
        size = req.headers.get("content-length", "")
        if (
            not size.isdigit()
            or len(size) > 8
            or int(size) > 1600000
            or "transfer-encoding" in req.headers
        ):
            return Response(status_code=413)
        if (
            req.headers.get("content-type", "").split(";")[0] != "application/json"
            or req.headers.get("sec-fetch-site") == "cross-site"
        ):
            return Response(status_code=415)
        bucket = limits[
            (
                req.client.host,
                req.url.path
                if req.url.path in ("/api/start", "/api/join")
                else "write",
            )
        ]
        t = time.monotonic()
        while bucket and bucket[0] < t - 60:
            bucket.popleft()
        if len(bucket) >= (30 if req.url.path == "/api/start" else 300):
            return Response(status_code=429)
        bucket.append(t)
    response = await call_next(req)
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin",
            "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; connect-src 'self' http://localhost:8889 http://127.0.0.1:8889; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
        }
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(req, exc):
    return JSONResponse(
        {"detail": "Check your input, coordinates or image format."}, 422
    )


@app.post("/api/start")
def start(body: Start):
    with transaction() as db:
        t = now() - (475000 if body.demo else 0)
        r = db.execute(
            "INSERT INTO rooms(title,center,demo,start) VALUES(?,?,?,?)",
            (body.title, json.dumps(body.center), body.demo, t),
        ).lastrowid
        uid, key = grant(db, r, "owner", body.name, body.team, t)
        _, invite = grant(db, r, "invite")
        _, review = grant(db, r, "review")
        if body.demo:
            seed(db, r, uid, body.center, t)
        tick(db, db.execute("SELECT * FROM rooms WHERE id=?", (r,)).fetchone())
        return {"key": key, "invite": invite, "review": review}


@app.post("/api/join")
def join(body: Input, authorization: str = Header()):
    with transaction() as db:
        _, room = authorize(db, authorization, ["invite"])
        _, key = grant(db, room["id"], "member", body.name, body.team)
        return {"key": key}


@app.get("/api/sync")
def sync(
    authorization: str = Header(),
    compact: bool = False,
    after: int = Query(0, ge=0, le=2**53),
):
    with transaction() as db:
        u, room = authorize(db, authorization, ["owner", "member", "review"])
        r = room["id"]
        if not room["end"]:
            if not u["online"]:
                log(db, r, u["id"], "reconnected")
            db.execute("UPDATE access SET seen=?,online=1 WHERE id=?", (now(), u["id"]))
        # Retain referenced frames and the latest fix from each source on live catch-up.
        if compact and not after and not room["end"]:
            rows = db.execute(
                """
                SELECT * FROM events WHERE room=:room AND (
                  kind NOT IN ('position','sample') OR
                  id IN (SELECT MAX(id) FROM events WHERE room=:room AND kind IN ('position','sample') GROUP BY actor,kind) OR
                  id IN (SELECT json_extract(data,'$.ref') FROM events WHERE room=:room AND kind IN ('message','drone_request'))
                ) ORDER BY id LIMIT 501""",
                {"room": r},
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT * FROM events WHERE room=? AND id>? ORDER BY id LIMIT 501",
                (r, after),
            ).fetchall()
        events = [unpack(row) for row in rows[:500]]
        return {
            "me": u["id"],
            "role": u["role"],
            "room": {**dict(room), "center": json.loads(room["center"])},
            "now": now(),
            "events": [e for e in events if visible(e, u) or room["end"]],
            "cursor": events[-1]["id"] if events else after,
            "more": len(rows) > 500,
        }


@app.get("/api/photo/{eid}")
def photo(eid: int, authorization: str = Header()):
    with transaction() as db:
        u, room = authorize(db, authorization, ["owner", "member", "review"])
        row = (
            db.execute(
                "SELECT * FROM events WHERE room=? AND id=? AND EXISTS(SELECT 1 FROM photos WHERE id=events.id)",
                (room["id"], eid),
            ).fetchone()
            if 0 < eid < 2**53
            else None
        )
        require(row and (room["end"] or visible(unpack(row), u)))
        return {
            "photo": db.execute(
                "SELECT data FROM photos WHERE id=?", (eid,)
            ).fetchone()[0]
        }


@app.post("/api/action")
def action(body: Action, authorization: str = Header()):
    with transaction() as db:
        u, room = authorize(db, authorization, ["owner", "member"])
        r, uid, k = room["id"], u["id"], body.kind
        found = db.execute(
            "SELECT id FROM events WHERE actor=? AND nonce=?", (uid, body.nonce)
        ).fetchone()
        if found:
            return {"id": found[0]}
        require(not room["end"], "Incident closed", 410)
        if k in ("close", "move", "pause", "resume", "fault"):
            require(u["role"] == "owner")
        if k == "leave":
            require(u["role"] == "member")
        data = {}
        if k in ("message", "pin", "line", "area", "move"):
            require(
                body.text or (k == "message" and body.photo), "Add a description", 422
            )
            data["text"] = body.text
        if k in ("position", "move", "pin", "area", "line"):
            minimum = {"area": 3, "line": 2}.get(k, 1)
            require(
                len(set(body.points)) >= minimum
                and (minimum > 1 or len(body.points) == 1),
                "Invalid geometry",
                422,
            )
            data["points"] = body.points
            if k == "position":
                data["accuracy"] = body.accuracy
        if k == "message":
            for target in body.to:
                require(
                    0 < target < 2**53
                    and db.execute(
                        "SELECT 1 FROM access WHERE id=? AND room=? AND gone=0 AND role IN ('owner','member','simulation')",
                        (target, r),
                    ).fetchone(),
                    "Recipient unavailable",
                    422,
                )
            data.update(to=body.to, urgent=body.urgent, photo=bool(body.photo))
        if k in ("ack", "remove") or (
            k in ("message", "area", "line", "pin") and body.ref
        ):
            row = db.execute(
                "SELECT * FROM events WHERE room=? AND id=?", (r, body.ref)
            ).fetchone()
            require(row)
            parent = unpack(row)
            require(visible(parent, u))
            data["ref"] = body.ref
            if k == "ack":
                require(parent["kind"] == "message" and uid != parent["actor"])
                if parent.get("to"):
                    data["to"] = parent["to"] + [parent["actor"]]
                require(
                    not db.execute(
                        "SELECT 1 FROM events WHERE room=? AND actor=? AND kind='ack' AND json_extract(data,'$.ref')=?",
                        (r, uid, body.ref),
                    ).fetchone(),
                    "Already acknowledged",
                    409,
                )
            elif k != "message":
                require(
                    parent["kind"] in ("area", "line", "pin")
                    and (u["role"] == "owner" or parent["actor"] == uid)
                )
                require(
                    not db.execute(
                        "SELECT 1 FROM events WHERE room=? AND kind IN ('remove','area','line','pin') AND json_extract(data,'$.ref')=?",
                        (r, body.ref),
                    ).fetchone(),
                    "Boundary already changed",
                    409,
                )
            else:
                require(not parent.get("to"), "Reference must be shared", 422)
        if k in ("pause", "resume"):
            require(room["paused"] != (k == "pause"), "Source already changed", 409)
            db.execute("UPDATE rooms SET paused=? WHERE id=?", (k == "pause", r))
        if k == "fault":
            require(body.target and body.scope, "Specify drone and fault scope", 422)
            data.update(target=body.target, scope=body.scope)
        if k == "drone_request":
            require(body.text, "Add a description", 422)
            require(
                bool(body.points) or body.ref is not None or body.subject is not None,
                "Specify a location, event, or person",
                422,
            )
            data["text"] = body.text
            if body.points:
                require(len(body.points) == 1, "Invalid geometry", 422)
                data["points"] = body.points
            if body.ref is not None:
                ref_row = db.execute(
                    "SELECT * FROM events WHERE room=? AND id=?", (r, body.ref)
                ).fetchone()
                require(ref_row, "Reference not found", 422)
                ref_parent = unpack(ref_row)
                require(
                    visible(ref_parent, u) and not ref_parent.get("to"),
                    "Reference must be shared",
                    422,
                )
                data["ref"] = body.ref
            if body.subject is not None:
                require(
                    db.execute(
                        "SELECT 1 FROM access WHERE id=? AND room=? AND gone=0 AND role IN ('owner','member','simulation')",
                        (body.subject, r),
                    ).fetchone(),
                    "Person unavailable",
                    422,
                )
                data["subject"] = body.subject
        if k == "drone_request_status":
            require(
                body.ref is not None and body.status,
                "Specify request and status",
                422,
            )
            req_row = db.execute(
                "SELECT * FROM events WHERE room=? AND id=?", (r, body.ref)
            ).fetchone()
            require(req_row and unpack(req_row)["kind"] == "drone_request", "Request not found", 422)
            data.update(ref=body.ref, status=body.status)
            if body.target:
                data["target"] = body.target
            if body.text:
                data["text"] = body.text
        if k == "leave":
            db.execute("UPDATE access SET gone=1 WHERE id=?", (uid,))
        t = now()
        eid = log(db, r, uid, k, data, body.nonce, t)
        if data.get("photo"):
            db.execute("INSERT INTO photos VALUES(?,?)", (eid, body.photo))
        if k == "fault" and not room["paused"]:
            db.execute("UPDATE rooms SET tick=0 WHERE id=?", (r,))
            tick(db, db.execute("SELECT * FROM rooms WHERE id=?", (r,)).fetchone())
        if k == "close":
            db.execute("UPDATE rooms SET end=? WHERE id=?", (t, r))
        return {"id": eid}


dist = Path(__file__).resolve().parents[1] / "frontend/dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
