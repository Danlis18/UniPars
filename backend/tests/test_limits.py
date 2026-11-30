"""Ліміти дій на користувача й кеш глибокої перевірки стану."""
import threading

import pytest
from conftest import MAKSYM, OLENA, as_user
from fastapi import HTTPException
from fastapi.routing import APIRoute

from app import main
from app.core import limits
from app.core.limits import RULES, Limiter

EXPECTED = {
    ("POST", "/api/tasks/{task_id}/submissions"), ("POST", "/api/tasks/{task_id}/files"), ("POST", "/api/posts"),
    ("POST", "/api/posts/{post_id}/attachments"), ("POST", "/api/posts/{post_id}/comments"), ("POST", "/api/reports"),
    ("POST", "/api/me/avatar"), ("POST", "/api/users/{user_id}/follow"), ("POST", "/api/billing/checkout"),
    ("POST", "/api/submissions/{submission_id}/regenerate"),
}


def n(action):
    return RULES[action][0][0]


def test_limit_is_per_user_and_says_when_to_retry(client):
    for _ in range(n("checkout")):
        assert client.post("/api/billing/checkout", headers=as_user(OLENA), json={"kind": "single"}).status_code == 201
    r = client.post("/api/billing/checkout", headers=as_user(OLENA), json={"kind": "single"})
    assert r.status_code == 429 and "Забагато" in r.json()["detail"] and int(r.headers["retry-after"]) > 0
    assert client.post("/api/billing/checkout", headers=as_user(MAKSYM), json={"kind": "single"}).status_code == 201
    assert client.get("/api/billing", headers=as_user(OLENA)).status_code == 200  # читати можна далі


def test_failed_attempts_count(client):
    for _ in range(n("report")):
        client.post("/api/reports", headers=as_user(OLENA), json={})
    assert client.post("/api/reports", headers=as_user(OLENA), json={}).status_code == 429


def test_unauthenticated_request_is_401_not_429(client):
    for _ in range(n("checkout") + 3):
        assert client.post("/api/billing/checkout", json={"kind": "single"}).status_code == 401


def test_window_slides(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(limits.time, "monotonic", lambda: clock[0])
    lim = Limiter()
    for _ in range(15):
        lim.check("comment", "u")
    with pytest.raises(HTTPException):
        lim.check("comment", "u")
    clock[0] += 60
    lim.check("comment", "u")


def test_daily_rule_applies_after_hourly_windows(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(limits.time, "monotonic", lambda: clock[0])
    lim = Limiter()
    for _ in range(3):
        for _ in range(10):
            lim.check("submit", "u")
        clock[0] += 3600
    with pytest.raises(HTTPException) as e:
        lim.check("submit", "u")
    assert "год" in e.value.detail


def test_parallel_requests_cannot_exceed_the_limit():
    lim, ok, lock = Limiter(), [], threading.Lock()

    def run():
        try:
            lim.check("submit", "u")
            with lock:
                ok.append(1)
        except HTTPException:
            pass

    ts = [threading.Thread(target=run) for _ in range(60)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(ok) == n("submit")


def test_old_counters_are_removed(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(limits.time, "monotonic", lambda: clock[0])
    lim = Limiter()
    for i in range(500):
        lim.check("submit", f"u{i}")
    clock[0] += 2 * 86400
    lim.check("submit", "new")
    assert len(lim._hits) == 1


def test_full_subscription_fits_into_one_hour():
    assert n("regenerate") >= 15


def test_every_costly_route_is_limited():
    found = {}
    for mod in (main.core, main.posts, main.tasks, main.billing, main.social):
        for r in mod.router.routes:
            if isinstance(r, APIRoute):
                for m in r.methods:
                    found[(m, "/api" + r.path)] = any("limit.<locals>" in d.call.__qualname__ for d in r.dependant.dependencies)
    assert EXPECTED <= found.keys()
    assert all(found[k] for k in EXPECTED)


def test_deep_health_is_cached(client, monkeypatch):
    calls = []
    monkeypatch.setattr(main, "_deep", {"until": float("-inf"), "out": {}})
    monkeypatch.setattr(main, "_deep_health", lambda: calls.append(1) or {"ok": True, "n": len(calls)})
    assert [client.get("/api/health?deep=1").json()["n"] for _ in range(5)] == [1] * 5
    monkeypatch.setattr(main, "DEEP_CACHE_SECONDS", 0)
    main._deep["until"] = 0
    assert client.get("/api/health?deep=1").json()["n"] == 2
    assert client.get("/api/health").json() == {"ok": True}
