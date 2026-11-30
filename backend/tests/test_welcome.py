"""Безкоштовна генерація: одна на пошту й пристрій, ліміт на мережу (міграція 19)."""
import dataclasses

import pytest
from conftest import MAKSYM, OLENA, SOFIIA, as_user

from app.core import auth, config
from app.core.deps import get_store
from app.services import billing, welcome

D1, D2, D3 = (f"0000000{i}-1111-2222-3333-444444444444" for i in (1, 2, 3))
EMAILS = {}


@pytest.fixture(autouse=True)
def one_free(monkeypatch):
    st = dataclasses.replace(config.get_settings(), free_generations=1, welcome_per_ip_day=10)
    monkeypatch.setattr(billing, "get_settings", lambda: st)
    real = auth.decode_token
    monkeypatch.setattr(auth, "decode_token", lambda t, s: dataclasses.replace(real(t, s), email=EMAILS.get(t[5:])))
    EMAILS.clear()


def bal(client, user, device=D1, ip="198.51.100.7"):
    h = as_user(user) | {"X-Real-IP": ip} | ({"X-Device-Id": device} if device else {})
    return client.get("/api/billing", headers=h).json()


def test_default_is_one():
    assert config.Settings.__dataclass_fields__["free_generations"].default == 1


def test_second_account_on_the_same_device_gets_nothing(client):
    assert bal(client, OLENA)["available"] == 1
    b = bal(client, MAKSYM, ip="203.0.113.9")
    assert b["available"] == 0 and "пристрої" in b["welcome_note"]
    assert bal(client, OLENA)["welcome_note"] is None and bal(client, OLENA)["available"] == 1  # вдруге не нараховує


def test_same_mailbox_written_differently_gets_nothing(client):
    EMAILS.update({OLENA: "Ivan.Franko@gmail.com", MAKSYM: "ivanfranko+2@googlemail.com"})
    assert bal(client, OLENA)["available"] == 1
    b = bal(client, MAKSYM, D2, "203.0.113.9")
    assert b["available"] == 0 and "пошти" in b["welcome_note"]


def test_disposable_mail_and_missing_device_get_nothing(client):
    EMAILS[OLENA] = "x@sub.mailinator.com"
    assert "тимчасової" in bal(client, OLENA)["welcome_note"]
    EMAILS[OLENA] = "x@lnu.edu.ua"
    for bad in (None, "", "abc"):
        b = bal(client, OLENA, bad)
        assert b["available"] == 0 and "Оновіть" in b["welcome_note"]
    assert bal(client, OLENA)["available"] == 1  # відмова не остаточна


def test_network_limit(client, monkeypatch):
    st = dataclasses.replace(billing.get_settings(), welcome_per_ip_day=1)
    monkeypatch.setattr(billing, "get_settings", lambda: st)
    assert bal(client, OLENA)["available"] == 1
    assert "мережі" in bal(client, MAKSYM, D2)["welcome_note"]
    assert bal(client, MAKSYM, D2, "203.0.113.9")["available"] == 1


def test_x_forwarded_for_does_not_bypass_the_limit(client, monkeypatch):
    st = dataclasses.replace(billing.get_settings(), welcome_per_ip_day=1)
    monkeypatch.setattr(billing, "get_settings", lambda: st)
    bal(client, OLENA)
    r = client.get("/api/billing", headers=as_user(MAKSYM) | {"X-Real-IP": "198.51.100.7", "X-Forwarded-For": "8.8.8.8", "X-Device-Id": D2})
    assert r.json()["available"] == 0


def test_those_who_already_got_it_keep_it_and_their_device_is_remembered(client):
    get_store().rpc("billing_grant_welcome", {"p_user": OLENA, "p_amount": 3})
    assert bal(client, OLENA)["available"] == 3
    assert bal(client, MAKSYM)["available"] == 0  # другий акаунт з того самого пристрою


def test_direct_regeneration_cannot_bypass_the_check(client):
    from conftest import did
    bal(client, OLENA)
    r = client.post(f"/api/submissions/{did('sub:db-lab1-iryna')}/regenerate", headers=as_user(MAKSYM) | {"X-Device-Id": D1}, json={})
    assert r.status_code == 402 and "пристрої" in r.json()["detail"]


def test_missing_migration_does_not_break_balance(client, monkeypatch):
    s = get_store()
    real = type(s).rpc

    def rpc(self, name, params):
        if name == "billing_claim_welcome":
            raise RuntimeError("function does not exist")
        return real(self, name, params)

    monkeypatch.setattr(type(s), "rpc", rpc)
    assert bal(client, OLENA)["available"] == 0


def test_only_fingerprints_are_stored(client):
    EMAILS[OLENA] = "olena@lnu.edu.ua"
    bal(client, OLENA)
    row = get_store().get("welcome_claims", user_id=OLENA)
    assert all(len(row[k]) == 64 for k in ("email_hash", "device_hash", "ip_hash")) and "olena" not in str(row["email_hash"])


@pytest.mark.parametrize("a,b,same", [
    ("2001:db8::1", "2001:db8::ffff", True), ("2001:db8::1", "2001:db8:0:1::1", False),
    ("::ffff:198.51.100.7", "198.51.100.7", True), ("198.51.100.7", "198.51.100.8", False)])
def test_networks(a, b, same):
    assert (welcome._network(a) == welcome._network(b)) is same
    assert welcome._network("сміття") is None
