import base64
import io
import secrets
import sqlite3

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.main import app, limits, maintain
from backend.store import log, transaction


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RELAY_DB", str(tmp_path / "test.sqlite"))
    limits.clear()
    with TestClient(app) as c:
        yield c


def auth(token):
    return {"Authorization": "Bearer " + token}


def start(c):
    return c.post(
        "/api/start",
        json={"name": "Owner", "team": "Ops", "title": "Test", "center": [18, 73]},
    ).json()


def join(c, room, name="Crew"):
    return c.post(
        "/api/join", headers=auth(room["invite"]), json={"name": name, "team": "Field"}
    ).json()["key"]


def sync(c, key, url=""):
    return c.get("/api/sync" + url, headers=auth(key))


def send(c, key, kind, **props):
    props.setdefault("nonce", secrets.token_hex(12))
    return c.post("/api/action", headers=auth(key), json=dict(kind=kind, **props))


def test_permissions_and_seal(client):
    room = start(client)
    key = room["key"]
    guest = join(client, room)
    assert sync(client, room["invite"]).status_code == 403
    assert sync(client, room["review"]).status_code == 403
    assert send(client, guest, "close").status_code == 403
    assert send(client, key, "close").is_success
    assert sync(client, guest).status_code == 410
    assert send(client, key, "message", text="late").status_code == 410
    assert send(client, room["review"], "message", text="edit").status_code == 403
    assert (
        client.post(
            "/api/join",
            headers=auth(room["invite"]),
            json={"name": "late", "team": "ops"},
        ).status_code
        == 410
    )
    events = sync(client, room["review"]).json()["events"]
    assert events[-1]["kind"] == "close"
    with transaction() as db:
        for sql in [
            "UPDATE events SET data='{}'",
            "DELETE FROM events",
            "UPDATE rooms SET end=NULL",
        ]:
            with pytest.raises(sqlite3.IntegrityError):
                db.execute(sql)
        with pytest.raises(sqlite3.IntegrityError):
            log(db, 1, 1, "message")


def test_private_photo_and_receipts(client):
    room = start(client)
    alice = join(client, room)
    bob = join(client, room, "Bob")
    outsider = start(client)["key"]
    receiver = sync(client, bob).json()["me"]
    out = io.BytesIO()
    Image.new("RGB", (8, 8)).save(out, "PNG")
    msg = send(
        client,
        alice,
        "message",
        text="Private",
        to=[receiver],
        photo=base64.b64encode(out.getvalue()).decode(),
    ).json()["id"]
    assert send(client, bob, "ack", ref=msg).is_success
    assert send(client, bob, "ack", ref=msg).status_code == 409
    for key in [room["key"], outsider]:
        assert client.get(f"/api/photo/{msg}", headers=auth(key)).status_code == 403
        assert send(client, key, "ack", ref=msg).status_code == 403
        assert not any(
            e.get("ref") == msg or e["id"] == msg
            for e in sync(client, key).json()["events"]
        )
    assert (
        send(client, outsider, "message", to=[receiver], text="wrong room").status_code
        == 422
    )
    assert (
        client.get(f"/api/photo/{msg}", headers=auth(bob))
        .json()["photo"]
        .startswith("/9j/")
    )
    assert send(client, room["key"], "close").is_success
    assert sync(client, room["review"]).json()["events"][-2]["kind"] == "ack"


@pytest.mark.parametrize(
    "payload",
    [
        {"text": "  "},
        {"text": "x\x00"},
        {"text": {"$ne": 1}},
        {"text": "abc", "role": "owner"},
        {"photo": "PHN2Zz4="},
        {"text": "x", "to": [-1]},
    ],
)
def test_validation(client, payload):
    assert send(client, start(client)["key"], "message", **payload).status_code == 422


def test_map_concurrency_and_retries(client):
    room = start(client)
    key = room["key"]
    member = join(client, room)
    assert (
        send(client, key, "area", points=[[1, 2]] * 3, text="area").status_code == 422
    )
    assert send(client, key, "position", points=[[99, 200]]).status_code == 422
    first = send(
        client, key, "pin", points=[[18, 73]], text="Stage", nonce="same-action"
    ).json()
    assert (
        first
        == send(
            client, key, "pin", points=[[18, 73]], text="Stage", nonce="same-action"
        ).json()
    )
    assert send(client, member, "remove", ref=first["id"]).status_code == 403
    assert send(
        client, key, "pin", ref=first["id"], points=[[19, 73]], text="Moved"
    ).is_success
    assert send(client, key, "remove", ref=first["id"]).status_code == 409


def test_disconnect_rejoin_leave(client):
    room = start(client)
    guest = join(client, room)
    with transaction() as db:
        db.execute("UPDATE access SET seen=0 WHERE role='member'")
    maintain()
    events = sync(client, guest).json()["events"]
    assert [e["kind"] for e in events if e["kind"].endswith("connected")] == [
        "disconnected",
        "reconnected",
    ]
    assert send(client, guest, "leave").is_success
    assert sync(client, guest).status_code == 403


def test_pagination_and_compact_sync(client):
    room = start(client)
    key = room["key"]
    with transaction() as db:
        for i in range(505):
            log(db, 1, 0, "sample", {"drones": []})
    first = sync(client, key).json()
    assert first["more"]
    second = sync(client, key, "?after=" + str(first["cursor"])).json()
    assert not second["more"] and first["cursor"] < second["events"][0]["id"]
    assert len(sync(client, key, "?compact=true").json()["events"]) == 2
    send(client, key, "close")
    assert sync(client, room["review"], "?compact=true").json()["more"]


def test_per_drone_faults_and_timestamps(client):
    room = start(client)
    key = room["key"]
    member = join(client, room)
    initial = sync(client, key).json()["events"]
    sample = next(e for e in initial if e["kind"] == "sample")
    atlas1, atlas2 = sample["drones"]
    assert {"frameAt", "telemetryAt", "positionAt"} <= set(atlas1.keys())
    assert send(client, member, "fault", target="Atlas 01", scope="video").status_code == 403
    assert send(client, key, "fault", target="Atlas 01").status_code == 422
    assert send(client, key, "fault", target="Atlas 01", scope="video").is_success
    after_freeze = sync(client, key).json()["events"]
    frozen_sample = [e for e in after_freeze if e["kind"] == "sample"][-1]
    d1, d2 = frozen_sample["drones"]
    assert d1["frameAt"] == atlas1["frameAt"]
    assert d1["frame"] == atlas1["frame"]
    assert d1["telemetryAt"] >= atlas1["telemetryAt"]
    assert d2["frameAt"] >= atlas2["frameAt"]
    assert send(client, key, "fault", target="Atlas 01", scope="disconnect").is_success
    after_disc = [
        e for e in sync(client, key).json()["events"] if e["kind"] == "sample"
    ][-1]["drones"]
    assert after_disc[0]["linkLost"] is True
    assert after_disc[0]["state"] == "Link lost"
    assert after_disc[1]["linkLost"] is False
    assert send(client, key, "fault", target="Atlas 01", scope="clear").is_success
    after_clear = [
        e for e in sync(client, key).json()["events"] if e["kind"] == "sample"
    ][-1]["drones"]
    assert after_clear[0]["linkLost"] is False
    assert after_clear[0]["state"] == "In flight"


def test_drone_requests_lifecycle(client):
    room = start(client)
    key = room["key"]
    guest = join(client, room, "Riya")
    guest_id = sync(client, guest).json()["me"]
    pin = send(client, key, "pin", points=[[18.65, 73.83]], text="Tank 3").json()["id"]
    assert send(client, guest, "drone_request", text="Missing target").status_code == 422
    req_sub = send(
        client, guest, "drone_request", text="Stay on us", subject=guest_id
    )
    assert req_sub.is_success
    req_id = req_sub.json()["id"]
    assert send(
        client, guest, "drone_request", text="Check Tank 3", ref=pin
    ).is_success
    assert any(
        e["id"] == req_id for e in sync(client, key).json()["events"]
    )
    assert (
        send(
            client, key, "drone_request_status", ref=pin, status="accepted"
        ).status_code
        == 422
    )
    for st in ("accepted", "on_target", "completed"):
        assert send(
            client,
            key,
            "drone_request_status",
            ref=req_id,
            status=st,
            target="Atlas 01",
        ).is_success
    assert send(client, key, "close").is_success
    assert (
        send(
            client, key, "drone_request", text="Late", subject=guest_id
        ).status_code
        == 410
    )
    review_kinds = [e["kind"] for e in sync(client, room["review"]).json()["events"]]
    assert "drone_request" in review_kinds
    assert "drone_request_status" in review_kinds
