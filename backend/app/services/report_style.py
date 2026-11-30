"""Стиль оформлення прикладу. Комбінацій 7560; для одного звіту вони не повторюються (unused_style).

Усі варіанти охайні: стиль однаковий у межах документа, без навмисних нерівностей."""
from __future__ import annotations

import math
import random

from app.repositories.store import Row

EMPHASIS = {"bold": "жирний", "italic": "курсив", "underline": "підкреслення"}
DENSITY = {"light": "2–3 ключові терміни на розділ", "medium": "4–6 ключових термінів і понять на розділ",
           "rich": "ключові терміни, назви команд у тексті та головна думка кожного абзацу"}
HEADING_STYLES = ("bold", "bold-caps", "bold-underline", "bold-italic", "bold-center")
OPTIONS = {
    "heading": list(HEADING_STYLES),
    "bullet": ["•", "–", "·", "*"],
    "paragraph": ["indent", "small-indent", "spaced"],
    "leading": [1.5, 1.3],
    "table": ["grid", "header", "lines"],
    "emphasis": [["bold"], ["italic"], ["underline"], ["bold", "italic"], ["bold", "underline"], ["italic", "underline"],
                 ["bold", "italic", "underline"]],
    "density": list(DENSITY),
}
TOTAL = math.prod(len(v) for v in OPTIONS.values())


def style_at(n: int) -> Row:
    st: Row = {"key": n}
    for name, values in OPTIONS.items():
        n, i = divmod(n, len(values))
        st[name] = values[i]
    return st


def unused_style(used: set) -> Row:
    """Випадковий стиль, якого для цього звіту ще не було ні в кого."""
    free = [n for n in range(TOTAL) if n not in used]
    return style_at(random.SystemRandom().choice(free or range(TOTAL)))
