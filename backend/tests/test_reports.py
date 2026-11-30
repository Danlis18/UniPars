"""Регенерація v2: унікальні стилі, перевірка висновків, PDF, «Мої звіти»."""
import asyncio
import io
import json

import pytest
from conftest import MAKSYM, OLENA, as_user, did

from app.core.deps import get_storage, get_store
from app.services import regeneration, report_pdf, report_text
from app.services.access import Access
from app.services.regeneration import RegenerationService
from app.services.report_style import TOTAL, style_at, unused_style

SUB = did("sub:db-lab1-iryna")
GOOD = ["Запустив(ла) сервер і під'єднав(ла) 3 клієнтів.", "Усі клієнти відповіли.", "Перевірив(ла) маршрути.",
        "Пакети дійшли без втрат.", "Причина в коректній масці мережі."]
SOURCE = "Хід роботи: 3 клієнти, маска 24. Висновок: усе працює."
GUIDE = {"questions": [{"q": f"q{i}", "a": "a"} for i in range(5)], "mistakes": ["a", "b", "c"], "checks": ["a", "b", "c"]}


def make(client, user=OLENA):
    p = client.post("/api/billing/checkout", headers=as_user(user), json={"kind": "single"}).json()
    client.post(f"/api/billing/mock/{p['id']}", headers=as_user(user), json={"success": True})
    return client.post(f"/api/submissions/{SUB}/regenerate", headers=as_user(user), json={}).json()["id"]


def test_styles_are_distinct_and_never_repeat():
    assert TOTAL == 7560
    assert len({json.dumps({k: v for k, v in style_at(n).items() if k != "key"}) for n in range(TOTAL)}) == TOTAL
    assert unused_style(set(range(TOTAL)) - {42})["key"] == 42


def test_style_is_unique_across_users_even_after_deletion(client, monkeypatch):
    monkeypatch.setattr(regeneration, "unused_style", lambda used: style_at(len(used)))
    a = make(client)
    client.delete(f"/api/regenerations/{a}", headers=as_user(OLENA))
    b = make(client, MAKSYM)
    s = get_store()
    assert s.get("regenerations", id=a)["options"]["style"]["key"] != s.get("regenerations", id=b)["options"]["style"]["key"]


def test_good_conclusion_passes():
    guide, paras = report_text.parse(json.dumps({**GUIDE, "conclusion": GOOD}), SOURCE, True)
    assert paras == GOOD and len(guide["questions"]) == 5


@pytest.mark.parametrize("change, why", [
    (lambda c: c[:-1], "речень"),
    (lambda c: [c[0].replace("3", "57"), *c[1:]], "57"),
    (lambda c: ["У цій лабораторній роботі все вийшло.", *c[1:]], "заборонений"),
    (lambda c: [*c[:2], "Навчився(лась) налаштовувати мережу.", *c[3:]], "заборонений"),
    (lambda c: [x.replace("(ла)", "") for x in c], "роду"),
    (lambda c: [1, *c[1:]], "рядків"),
])
def test_bad_conclusion_is_rejected(change, why):
    with pytest.raises(ValueError, match=why):
        report_text.parse(json.dumps({**GUIDE, "conclusion": change(GOOD)}), SOURCE, True)


@pytest.mark.parametrize("raw", ["", "нема", "{", "[]", json.dumps({**GUIDE, "questions": []}), json.dumps({**GUIDE, "mistakes": None})])
def test_bad_answer_is_rejected(raw):
    with pytest.raises(ValueError):
        report_text.parse(raw, SOURCE, False)


def test_only_conclusion_is_replaced_and_figures_stay():
    sec = [{"heading": "Хід", "blocks": [{"type": "paragraph", "text": "дія"}]},
           {"heading": "4. Висновки", "blocks": [{"type": "paragraph", "text": "старе"}, {"type": "figure", "n": 1}]}]
    report_text.replace_conclusion(sec, report_text.find_conclusion(sec), ["нове"])
    assert sec[0]["blocks"][0]["text"] == "дія"
    assert [b["type"] for b in sec[1]["blocks"]] == ["paragraph", "figure"] and sec[1]["blocks"][0]["text"] == "нове"
    inline = [{"heading": "Хід", "blocks": [{"type": "paragraph", "text": "дія"}, {"type": "paragraph", "text": "**Висновок:** старе"}]}]
    report_text.replace_conclusion(inline, report_text.find_conclusion(inline), ["нове"])
    assert [b["text"] for b in inline[0]["blocks"]] == ["дія", "Висновок: нове"]
    assert report_text.find_conclusion([{"heading": "Хід", "blocks": []}]) is None


class Scripted:
    def __init__(self, answers):
        self.answers, self.prompts = list(answers), []

    async def stream(self, _system, messages):
        self.prompts.append(messages[0].content)
        yield self.answers.pop(0)


def enrich(monkeypatch, answers):
    import app.integrations.ai.factory as factory

    p = Scripted(answers)
    monkeypatch.setattr(factory, "get_provider", lambda: p)
    monkeypatch.setattr(regeneration, "_slots", None)
    result = {"sections": [{"heading": "Висновки", "blocks": [{"type": "paragraph", "text": "старе"}]}]}
    asyncio.run(RegenerationService(get_store(), Access(get_store(), OLENA))._enrich(result, SOURCE))
    return result, p


def test_rejected_answer_is_retried_with_the_reason(client, monkeypatch):
    bad = json.dumps({**GUIDE, "conclusion": ["Отже, усе добре."]})
    result, p = enrich(monkeypatch, [bad, json.dumps({**GUIDE, "conclusion": GOOD})])
    assert [b["text"] for b in result["sections"][0]["blocks"]] == GOOD and result["guide"]["checks"] == ["a", "b", "c"]
    assert "відхилено" not in p.prompts[0] and "відхилено" in p.prompts[1]


def test_three_bad_answers_fail_so_the_generation_is_refunded(client, monkeypatch):
    with pytest.raises(ValueError, match="повернуто"):
        enrich(monkeypatch, ["{}"] * 3)


def _png(mode="RGBA"):
    from PIL import Image

    out = io.BytesIO()
    Image.new(mode, (900, 700), 0).save(out, "PNG")
    return out.getvalue()


RICH = {"heading_style": "bold", "title_page": {"top": ["Міністерство"], "center": ["Звіт", "«ТЕМА»"], "right": ["Виконав:", "Данило Галицький"], "bottom": ["Львів 2026"]},
        "sections": [{"heading": "Хід **роботи**", "blocks": [
            {"type": "paragraph", "text": "Їжак ґанок **термін** *курсив* __підкр__ → ≤ α √ ✓ " + "довгеслово" * 40},
            {"type": "list", "ordered": True, "start": 3, "items": ["перший", "другий"]}, {"type": "list", "items": ["а", "б"]},
            {"type": "code", "text": "for i in x:\n\tprint(i)  # коментар\n" * 60}, {"type": "table", "rows": [["a", "b"], ["1"]]},
            {"type": "table", "rows": [["один"]]}, {"type": "figure", "n": 1}, {"type": "figure", "n": 2}, {"type": "figure", "n": 9},
            {"type": "паскудний блок"}]}, {"heading": "", "blocks": []}]}


@pytest.mark.parametrize("n", [0, 1, 2, 3, 4, 777, 2500, 5041, TOTAL - 1])
def test_pdf_has_the_mark_on_every_page_in_any_style(n):
    from pypdf import PdfReader

    st = style_at(n)
    data = report_pdf.build_pdf({**RICH, "heading_style": st["heading"]}, st, [_png(), b"not an image"])
    pages = PdfReader(io.BytesIO(data)).pages
    assert len(pages) >= 3 and all("Приклад оформлення" in p.extract_text() for p in pages)
    assert "Данило Галицький" in pages[0].extract_text()
    body = " ".join(p.extract_text() for p in pages)
    assert all(c in body for c in "→≤αґЇ√✓")  # жоден символ не зникає
    assert report_pdf.render_page(data, 1)[8:12] == b"WEBP" and report_pdf.render_page(data, 99) is None


def test_owner_only_pages_guide_and_list(client):
    rid = make(client)
    g = client.get(f"/api/regenerations/{rid}", headers=as_user(OLENA)).json()
    assert len(g["guide"]["questions"]) == 5
    page = client.get(f"/api/regenerations/{rid}/pages/1", headers=as_user(OLENA))
    assert page.headers["content-type"] == "image/webp" and "no-store" in page.headers["cache-control"]
    assert client.get(f"/api/regenerations/{rid}/pages/0", headers=as_user(OLENA)).status_code == 404
    for method, path in (("get", ""), ("get", "/pages/1"), ("delete", "")):
        assert getattr(client, method)(f"/api/regenerations/{rid}{path}", headers=as_user(MAKSYM)).status_code == 404
        assert getattr(client, method)(f"/api/regenerations/{rid}{path}").status_code == 401
    row = client.get("/api/regenerations", headers=as_user(OLENA)).json()[0]
    assert row["task"]["subject"]["name"] and "guide" not in row


def test_delete_removes_file_and_content_but_not_the_ledger(client):
    rid = make(client)
    path = get_store().get("regenerations", id=rid)["result"]["pdf"]
    before = client.get("/api/billing", headers=as_user(OLENA)).json()["available"]
    assert client.delete(f"/api/regenerations/{rid}", headers=as_user(OLENA)).status_code == 204
    with pytest.raises(FileNotFoundError):
        get_storage().get(path)
    assert get_store().get("regenerations", id=rid)["result"] == {"deleted": True}
    assert client.get(f"/api/regenerations/{rid}", headers=as_user(OLENA)).status_code == 404
    assert client.get("/api/regenerations", headers=as_user(OLENA)).json() == []
    assert client.get("/api/billing", headers=as_user(OLENA)).json()["available"] == before


def test_running_cannot_be_deleted(client):
    rid = make(client)
    get_store().update("regenerations", {"id": rid}, {"status": "running"})
    assert client.delete(f"/api/regenerations/{rid}", headers=as_user(OLENA)).status_code == 409


def test_old_generation_without_pdf_still_opens(client):
    rid = make(client)
    s = get_store()
    res = {k: v for k, v in s.get("regenerations", id=rid)["result"].items() if k not in ("pdf", "pages", "guide")}
    s.update("regenerations", {"id": rid}, {"result": {**res, "figures": ["нема/такого.png"]}, "options": {}})
    g = client.get(f"/api/regenerations/{rid}", headers=as_user(OLENA)).json()
    assert g["pages"] >= 1 and g["guide"] is None
    assert client.get(f"/api/regenerations/{rid}/pages/1", headers=as_user(OLENA)).status_code == 200
