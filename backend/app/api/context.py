from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Request

from app.core.auth import CurrentUser, current_user
from app.core.deps import get_store
from app.repositories.store import Store
from app.services.access import Access
from app.services.welcome import Client, client_of


@dataclass
class Ctx:
    user: CurrentUser
    store: Store
    access: Access
    client: Client


def ctx(request: Request, user: CurrentUser = Depends(current_user)) -> Ctx:
    store = get_store()
    return Ctx(user=user, store=store, access=Access(store, user.id), client=client_of(request, user.email))
