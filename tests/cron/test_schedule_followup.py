import json
from concurrent.futures import ThreadPoolExecutor

import pytest

from cron.jobs import get_job, list_jobs
from cron.runtime_context import activate_parent_job, reset_parent_job
from tools.cronjob_tools import check_followup_requirements, schedule_followup


PARENT = {
    "id": "parent-1",
    "name": "Dreaming",
    "prompt": "reflect",
    "schedule": {"kind": "cron", "expression": "0 3 * * *"},
    "provider": "openai-codex",
    "model": "gpt-5.5",
    "base_url": None,
    "deliver": "photon:rob:ambient",
    "origin": {"platform": "photon", "chat_id": "rob", "thread_id": "ambient"},
    "continuation_target": {
        "platform": "photon",
        "chat_id": "rob",
        "thread_id": "ambient",
    },
    "attach_to_session": True,
    "enabled_toolsets": ["web", "followup"],
    "workdir": "/tmp",
}


@pytest.fixture(autouse=True)
def _isolated_cron_storage(tmp_path, monkeypatch):
    monkeypatch.setattr("cron.jobs.CRON_DIR", tmp_path / "cron")
    monkeypatch.setattr("cron.jobs.JOBS_FILE", tmp_path / "cron" / "jobs.json")
    monkeypatch.setattr("cron.jobs.OUTPUT_DIR", tmp_path / "cron" / "output")


def _call(parent=PARENT, **overrides):
    token = activate_parent_job(parent)
    try:
        args = {
            "prompt": "Check whether the package arrived and only report a change.",
            "schedule": "2099-01-01T12:00:00+00:00",
        }
        args.update(overrides)
        return json.loads(schedule_followup(**args))
    finally:
        reset_parent_job(token)


def test_schedule_followup_requires_active_cron_parent():
    assert check_followup_requirements() is False
    result = json.loads(
        schedule_followup(
            prompt="check later",
            schedule="2099-01-01T12:00:00+00:00",
        )
    )
    assert result["success"] is False
    assert "active cron" in result["error"]


def test_followup_tool_is_available_only_inside_parent_context():
    assert check_followup_requirements() is False
    token = activate_parent_job(PARENT)
    try:
        assert check_followup_requirements() is True
    finally:
        reset_parent_job(token)
    assert check_followup_requirements() is False


def test_tool_definition_cache_tracks_parent_context():
    from model_tools import _clear_tool_defs_cache, get_tool_definitions
    from tools.registry import invalidate_check_fn_cache

    def tool_names():
        definitions = get_tool_definitions(
            disabled_toolsets=["cronjob", "messaging", "clarify"],
            quiet_mode=True,
        )
        return {item["function"]["name"] for item in definitions}

    _clear_tool_defs_cache()
    invalidate_check_fn_cache()
    assert "schedule_followup" not in tool_names()
    token = activate_parent_job(PARENT)
    try:
        names = tool_names()
        assert "schedule_followup" in names
        assert "cronjob" not in names
    finally:
        reset_parent_job(token)
        _clear_tool_defs_cache()
        invalidate_check_fn_cache()
    assert "schedule_followup" not in tool_names()


def test_schedule_followup_creates_one_shot_with_inherited_context():
    result = _call()
    assert result["success"] is True

    child = get_job(result["job_id"])
    assert child is not None
    assert child["schedule"]["kind"] == "once"
    assert child["repeat"] == {"times": 1, "completed": 0}
    assert child["provider"] == PARENT["provider"]
    assert child["model"] == PARENT["model"]
    assert child["deliver"] == PARENT["deliver"]
    assert child["origin"] == PARENT["origin"]
    assert child["continuation_target"] == PARENT["continuation_target"]
    assert child["attach_to_session"] is True
    assert child["parent_job_id"] == PARENT["id"]
    assert child["followup_depth"] == 1


def test_schedule_followup_inherits_parent_skills_when_not_overridden():
    result = _call(parent={**PARENT, "skills": ["dreaming"]})
    child = get_job(result["job_id"])
    assert child is not None
    assert child["skills"] == ["dreaming"]


def test_schedule_followup_rejects_non_one_shot_schedule():
    result = _call(schedule="every 2h")
    assert result["success"] is False
    assert "one-shot" in result["error"]


def test_schedule_followup_rejects_recursive_child():
    child_parent = {**PARENT, "followup_depth": 1}
    result = _call(parent=child_parent)
    assert result["success"] is False
    assert "cannot schedule another" in result["error"]


def test_schedule_followup_deduplicates_same_parent_edge():
    first = _call()
    second = _call()
    assert second["success"] is True
    assert second["deduplicated"] is True
    assert second["job_id"] == first["job_id"]


def test_deduplicated_calls_do_not_consume_followup_quota():
    token = activate_parent_job(PARENT)
    try:
        first = json.loads(schedule_followup(prompt="same", schedule="2099-01-01T12:00:00+00:00"))
        for _ in range(4):
            duplicate = json.loads(
                schedule_followup(prompt="same", schedule="2099-01-01T12:00:00+00:00")
            )
            assert duplicate["deduplicated"] is True
        second = json.loads(schedule_followup(prompt="second", schedule="2099-01-01T12:00:00+00:00"))
        third = json.loads(schedule_followup(prompt="third", schedule="2099-01-01T12:00:00+00:00"))
        assert first["success"] and second["success"] and third["success"]
    finally:
        reset_parent_job(token)


def test_concurrent_followup_calls_create_only_one_child():
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: _call(), range(4)))
    assert len({result["job_id"] for result in results}) == 1
    assert len(list_jobs(include_disabled=True)) == 1
