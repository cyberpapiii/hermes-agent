import pytest

from cron.jobs import create_job, update_job
from cron.scheduler import _resolve_continuation_target, _target_matches_origin


@pytest.fixture(autouse=True)
def _isolated_cron_storage(tmp_path, monkeypatch):
    monkeypatch.setattr("cron.jobs.CRON_DIR", tmp_path / "cron")
    monkeypatch.setattr("cron.jobs.JOBS_FILE", tmp_path / "cron" / "jobs.json")
    monkeypatch.setattr("cron.jobs.OUTPUT_DIR", tmp_path / "cron" / "output")


def test_create_job_persists_normalized_continuation_target():
    job = create_job(
        prompt="follow up",
        schedule="2099-01-01T12:00:00+00:00",
        deliver="photon:rob:thread-7",
        attach_to_session=True,
        continuation_target={
            "platform": "Photon",
            "chat_id": "rob",
            "thread_id": "thread-7",
            "user_id": 42,
        },
    )

    assert job["continuation_target"] == {
        "platform": "photon",
        "chat_id": "rob",
        "thread_id": "thread-7",
        "user_id": "42",
    }


def test_explicit_continuation_target_overrides_creator_origin():
    job = {
        "origin": {"platform": "telegram", "chat_id": "creator"},
        "continuation_target": {
            "platform": "photon",
            "chat_id": "rob",
            "thread_id": "ambient",
        },
    }

    target = _resolve_continuation_target(job)
    assert target is not None
    assert target == job["continuation_target"]
    assert _target_matches_origin(target, "photon", "rob", "ambient") is True
    assert _target_matches_origin(target, "telegram", "creator", None) is False


def test_continuation_target_falls_back_to_origin():
    origin = {"platform": "photon", "chat_id": "rob"}
    assert _resolve_continuation_target({"origin": origin}) == origin


def test_update_job_normalizes_continuation_target():
    job = create_job(prompt="p", schedule="every 1h")
    updated = update_job(
        job["id"],
        {"continuation_target": {"platform": " Photon ", "chat_id": " rob "}},
    )
    assert updated is not None
    assert updated["continuation_target"] == {"platform": "photon", "chat_id": "rob"}


def test_update_job_rejects_incomplete_continuation_target():
    job = create_job(prompt="p", schedule="every 1h")
    with pytest.raises(ValueError, match="requires platform and chat_id"):
        update_job(job["id"], {"continuation_target": {"platform": "photon"}})
