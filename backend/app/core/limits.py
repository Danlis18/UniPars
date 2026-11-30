"""Ліміти дій на користувача: спам у модерацію, переповнення сховища, витрати на AI.

Лічильники живуть у пам'яті процесу (сервер один; перед кількома репліками — перенести в базу).
Рахуються спроби, а не лише успіхи: інакше невдалі запити можна повторювати без обмежень.
"""
from __future__ import annotations

import math
import threading
import time
from collections import deque

from fastapi import Depends, HTTPException

from app.core.auth import CurrentUser, current_user

MINUTE, HOUR, DAY = 60, 3600, 86400
# дія → [(скільки, за скільки секунд)]
RULES: dict[str, list[tuple[int, int]]] = {
    "submit": [(10, HOUR), (30, DAY)],
    "upload": [(40, HOUR), (150, DAY)],
    "avatar": [(10, HOUR)],
    "question": [(10, HOUR), (40, DAY)],
    "comment": [(15, MINUTE), (150, HOUR)],
    "report": [(10, HOUR), (30, DAY)],
    "reaction": [(60, MINUTE)],
    "follow": [(30, MINUTE), (200, HOUR)],
    "profile": [(40, HOUR)],
    "checkout": [(15, HOUR), (40, DAY)],
    "regenerate": [(25, HOUR), (60, DAY)],
}


class Limiter:
    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = {}
        self._lock = threading.Lock()
        self._pruned = 0.0

    def check(self, action: str, user_id: str) -> None:
        now, rules = time.monotonic(), RULES[action]
        with self._lock:
            self._prune(now)
            q = self._hits.setdefault((action, user_id), deque())
            longest = max(w for _, w in rules)
            while q and now - q[0] >= longest:
                q.popleft()
            for count, window in rules:
                recent = [t for t in q if now - t < window]
                if len(recent) >= count:
                    wait = max(1, math.ceil(window - (now - recent[-count])))
                    raise HTTPException(429, f"Забагато дій за короткий час. Спробуйте {_when(wait)}.",
                                        headers={"Retry-After": str(wait)})
            q.append(now)

    def _prune(self, now: float) -> None:
        if now - self._pruned < HOUR:
            return
        self._pruned = now
        for key in [k for k, q in self._hits.items() if not q or now - q[-1] >= max(w for _, w in RULES[k[0]])]:
            del self._hits[key]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def _when(seconds: int) -> str:
    if seconds <= 90:
        return "за хвилину"
    if seconds < HOUR:
        return f"за {math.ceil(seconds / 60)} хв"
    return f"за {math.ceil(seconds / HOUR)} год"


limiter = Limiter()


def limit(action: str):
    assert action in RULES

    def dep(user: CurrentUser = Depends(current_user)) -> None:
        limiter.check(action, user.id)

    return Depends(dep)
