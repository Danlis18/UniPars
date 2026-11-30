"""Завислі генерації: перезапуск сервера не забирає генерацію й не блокує студента."""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from conftest import OLENA, as_user, did

from app.core.deps import get_store
from app.services import regeneration
from app.services.access import Access
from app.services.regeneration import RegenerationService, recover_stuck

SUB = did("sub:db-lab1-iryna")


class NoRun:
    """Процес зупинили до виконання фонової задачі."""
    def __init__(self):
        self.task = None

    def add_task(self, fn, *a):
        self.task = (fn, a)


@pytest.fixture(autouse=True)
def clean():
    regeneration._active.clear()
    yield
    regeneration._active.clear()


def credits(client):
    return client.get("/api/billing", headers=as_user(OLENA)).json()["credits"]


def started(client, n=1):
    p = client.post("/api/billing/checkout", headers=as_user(OLENA), json={"kind": "single", "quantity": n}).json()
    client.post(f"/api/billing/mock/{p['id']}", headers=as_user(OLENA), json={"success": True})
    bg, s = NoRun(), get_store()
    row = RegenerationService(s, Access(s, OLENA)).start(SUB, {}, object(), bg)
    return s, row["id"], bg


def later(minutes):
    return datetime.now(timezone.utc) + timedelta(minutes=minutes)


def test_restart_refunds_and_unblocks(client):
    s, rid, _ = started(client)
    regeneration._active.clear()  # новий процес нічого не знає про стару задачу
    assert credits(client) == 0
    assert client.post(f"/api/submissions/{SUB}/regenerate", headers=as_user(OLENA), json={}).status_code == 429
    assert recover_stuck(s, later(5)) == 0  # ще може виконуватись у старому процесі
    assert recover_stuck(s, later(16)) == 1
    assert recover_stuck(s, later(17)) == 0 and credits(client) == 1  # повернуто рівно один раз
    assert s.get("regenerations", id=rid)["status"] == "failed"
    assert client.post(f"/api/submissions/{SUB}/regenerate", headers=as_user(OLENA), json={}).status_code == 201


def test_live_job_is_not_touched_however_long_it_waits_in_the_queue(client):
    s, rid, _ = started(client)
    assert recover_stuck(s, later(600)) == 0
    assert s.get("regenerations", id=rid)["status"] == "running" and credits(client) == 0


def test_late_result_cannot_override_a_refund(client):
    s, rid, _ = started(client)
    regeneration._active.clear()
    recover_stuck(s, later(16))
    svc = RegenerationService(s, Access(s, OLENA))
    assert asyncio.run(svc._finish(rid, {"status": "done", "result": {"sections": []}})) is False
    assert s.get("regenerations", id=rid)["status"] == "failed" and credits(client) == 1


def test_finished_job_is_never_refunded(client):
    s, rid, _ = started(client)
    regeneration._active.clear()
    s.update("regenerations", {"id": rid}, {"status": "done", "result": {"sections": []}})
    assert recover_stuck(s, later(600)) == 0 and credits(client) == 0


def test_lost_refund_is_retried(client):
    s, rid, _ = started(client)
    s.update("regenerations", {"id": rid}, {"status": "failed", "completed_at": later(0).isoformat()})
    assert credits(client) == 0
    recover_stuck(s)
    recover_stuck(s)
    assert credits(client) == 1


def test_failed_insert_refunds(client, monkeypatch):
    s, _, _ = started(client, 2)
    s.update("regenerations", {"user_id": OLENA}, {"status": "done"})
    real = type(s).insert

    def insert(self, table, row):
        if table == "regenerations":
            raise RuntimeError("db down")
        return real(self, table, row)

    monkeypatch.setattr(type(s), "insert", insert)
    with pytest.raises(RuntimeError):
        RegenerationService(s, Access(s, OLENA)).start(SUB, {}, object(), NoRun())
    assert credits(client) == 1


def test_job_leaves_the_active_set_even_on_failure(client):
    s, rid, bg = started(client)
    assert rid in regeneration._active
    fn, args = bg.task
    asyncio.run(fn(*args))  # сховище недоступне → помилка → повернення
    assert rid not in regeneration._active and credits(client) == 1


def test_hung_ai_request_times_out(client, monkeypatch):
    class Hung:
        async def stream(self, *_):
            await asyncio.sleep(30)
            yield ""

    import app.integrations.ai.factory as factory
    monkeypatch.setattr(factory, "get_provider", lambda: Hung())
    monkeypatch.setattr(regeneration, "AI_DEADLINE", 0.05)
    monkeypatch.setattr(regeneration, "_slots", None)
    svc = RegenerationService(get_store(), Access(get_store(), OLENA))
    with pytest.raises(TimeoutError):
        asyncio.run(svc._generate("т", {"style": {"emphasis": ["bold"], "density": "light", "seed": 1, "heading": "bold"}}))
