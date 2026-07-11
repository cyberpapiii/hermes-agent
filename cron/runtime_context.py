"""Per-run context for constrained follow-ups created by cron agents."""

from contextvars import ContextVar, Token
from typing import Any, Dict, Optional, Tuple

_parent_job: ContextVar[Optional[Dict[str, Any]]] = ContextVar(
    "hermes_cron_parent_job", default=None
)
_followup_count: ContextVar[int] = ContextVar("hermes_cron_followup_count", default=0)


def activate_parent_job(job: Dict[str, Any]) -> Tuple[Token, Token]:
    """Expose a copy of the active cron job and reset its child-call budget."""
    return _parent_job.set(dict(job)), _followup_count.set(0)


def reset_parent_job(tokens: Tuple[Token, Token]) -> None:
    parent_token, count_token = tokens
    _followup_count.reset(count_token)
    _parent_job.reset(parent_token)


def get_parent_job() -> Optional[Dict[str, Any]]:
    parent = _parent_job.get()
    return dict(parent) if parent is not None else None


def claim_followup_slot(limit: int = 3) -> bool:
    count = _followup_count.get()
    if count >= limit:
        return False
    _followup_count.set(count + 1)
    return True


def release_followup_slot() -> None:
    count = _followup_count.get()
    if count > 0:
        _followup_count.set(count - 1)
