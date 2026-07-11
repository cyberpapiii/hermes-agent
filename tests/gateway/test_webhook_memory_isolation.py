"""Machine-triggered webhooks must not enter user memory pipelines."""

import importlib
import asyncio
import sys
import types
from types import SimpleNamespace

from gateway.config import Platform, PlatformConfig
from gateway.platforms.base import BasePlatformAdapter, SendResult
from gateway.session import SessionSource


class _Adapter(BasePlatformAdapter):
    def __init__(self, platform: Platform):
        super().__init__(PlatformConfig(enabled=True, token="test"), platform)

    async def connect(self, *, is_reconnect: bool = False) -> bool:
        return True

    async def disconnect(self) -> None:
        return None

    async def send(self, chat_id, content, reply_to=None, metadata=None) -> SendResult:
        return SendResult(success=True, message_id="sent-1")

    async def get_chat_info(self, chat_id: str):
        return {"id": chat_id}


class _CaptureAgent:
    last_init = {}

    def __init__(self, **kwargs):
        type(self).last_init = dict(kwargs)
        self.tools = []
        self._interrupt_requested = False

    @property
    def is_interrupted(self) -> bool:
        return self._interrupt_requested

    def run_conversation(self, message, conversation_history=None, task_id=None):
        return {"final_response": "done", "messages": [], "api_calls": 1}


def _make_runner(adapter: _Adapter):
    gateway_run = importlib.import_module("gateway.run")
    runner = object.__new__(gateway_run.GatewayRunner)
    runner.adapters = {adapter.platform: adapter}
    runner._voice_mode = {}
    runner._prefill_messages = []
    runner._ephemeral_system_prompt = ""
    runner._reasoning_config = None
    runner._provider_routing = {}
    runner._fallback_model = None
    runner._session_db = None
    runner._running_agents = {}
    runner._session_run_generation = {}
    runner.hooks = SimpleNamespace(loaded_hooks=False)
    runner.config = SimpleNamespace(
        thread_sessions_per_user=False,
        group_sessions_per_user=False,
        stt_enabled=False,
    )
    return runner


async def _run_once(monkeypatch, tmp_path, platform: Platform):
    fake_dotenv = types.ModuleType("dotenv")
    setattr(fake_dotenv, "load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setitem(sys.modules, "dotenv", fake_dotenv)

    fake_run_agent = types.ModuleType("run_agent")
    setattr(fake_run_agent, "AIAgent", _CaptureAgent)
    monkeypatch.setitem(sys.modules, "run_agent", fake_run_agent)

    gateway_run = importlib.import_module("gateway.run")
    monkeypatch.setattr(gateway_run, "_hermes_home", tmp_path)
    monkeypatch.setattr(
        gateway_run,
        "_resolve_runtime_agent_kwargs",
        lambda: {"api_key": "fake"},
    )

    adapter = _Adapter(platform)
    runner = _make_runner(adapter)
    source = SessionSource(
        platform=platform,
        chat_id="webhook:inbox:test" if platform == Platform.WEBHOOK else "chat-1",
        chat_type="webhook" if platform == Platform.WEBHOOK else "dm",
        user_id="webhook:inbox" if platform == Platform.WEBHOOK else "user-1",
    )

    await runner._run_agent(
        message="synthetic event" if platform == Platform.WEBHOOK else "human message",
        context_prompt="",
        history=[],
        source=source,
        session_id=f"session-{platform.value}",
        session_key=f"agent:main:{platform.value}:test",
    )
    return _CaptureAgent.last_init


def test_webhook_agent_skips_memory(monkeypatch, tmp_path):
    kwargs = asyncio.run(_run_once(monkeypatch, tmp_path, Platform.WEBHOOK))
    assert kwargs["skip_memory"] is True


def test_human_gateway_agent_keeps_memory(monkeypatch, tmp_path):
    kwargs = asyncio.run(_run_once(monkeypatch, tmp_path, Platform.TELEGRAM))
    assert kwargs["skip_memory"] is False
