#!/usr/bin/env python3
"""Antigravity PreToolUse hook for OwnRead (standalone, fail-closed, matcher="*").

Contract (Antigravity PreToolUse):
  stdin:  camelCase JSON {"toolCall": {"name": ..., "args": {...}}, "cwd": ..., ...}
  stdout: JSON {"decision": "allow"|"deny"|"force_ask", "reason": "..."}
          Always exits 0 so Antigravity never fails open on hook errors.
"""
from __future__ import annotations

import json
import signal
import sys
from pathlib import Path

WATCHDOG_SECONDS = 8  # Shorter than .agents/hooks.json timeout (10s) to prevent fail-open timeout.
SCRIPT_DIR = Path(__file__).resolve().parent

FAST_ALLOW_TOOLS = frozenset({
    "send_message",
    "list_resources",
    "read_resource",
    "update_focus",
    "update_steps",
    "ask_question",
    "search_web",
    "search_marketplace",
    "list_plugin_accounts",
    "manage_subagents",
    "manage_task",
})
FAST_ALLOW_PREFIXES = (
    "mcp_gemini-api_gemini-api-docs_",
    "mcp_google-developer-knowledge_",
)

FILE_TOOLS = frozenset({
    "read_file",
    "view_file",
    "write_file",
    "write_to_file",
    "edit_file",
    "replace_file_content",
    "multi_replace_file_content",
})
WRITE_TOOLS = frozenset({
    "write_file",
    "write_to_file",
    "edit_file",
    "replace_file_content",
    "multi_replace_file_content",
})
SEARCH_TOOLS = frozenset({
    "grep_search",
    "find_by_name",
    "list_dir",
    "view_file_outline",
    "view_code_item",
})
PATH_ARG_KEYS = (
    "Path",
    "path",
    "TargetFile",
    "File",
    "file_path",
    "filePath",
    "SearchPath",
    "SearchDirectory",
    "DirectoryPath",
    "AbsolutePath",
)


def emit(decision: str, reason: str = "") -> int:
    payload: dict[str, str] = {"decision": decision}
    if reason:
        payload["reason"] = reason
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    return 0


def _on_timeout(_signum: int, _frame: object) -> None:
    emit("deny", "PreToolUse 훅 타임아웃으로 안전 차단했습니다(fail-closed).")
    sys.exit(0)


def _collect_all_strings(obj: object) -> list[str]:
    """Recursively extracts all string values from tool args so no write field can bypass secret scanning."""
    out: list[str] = []
    if isinstance(obj, str):
        out.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            out.extend(_collect_all_strings(v))
    elif isinstance(obj, list):
        for item in obj:
            out.extend(_collect_all_strings(item))
    return out


def _load_secret_guard():
    script_dir_str = str(SCRIPT_DIR)
    if script_dir_str not in sys.path:
        sys.path.insert(0, script_dir_str)
    import secret_guard
    return secret_guard


def evaluate(payload: dict) -> tuple[str, str]:
    tool_call = payload.get("toolCall")
    if not isinstance(tool_call, dict):
        return ("deny", "잘못된 PreToolUse 입력(toolCall 누락)으로 차단했습니다.")

    name = str(tool_call.get("name") or "").strip()
    args = tool_call.get("args")
    if not isinstance(args, dict):
        args = {}

    if name in FAST_ALLOW_TOOLS or name.startswith(FAST_ALLOW_PREFIXES):
        return ("allow", "")

    secret_guard = _load_secret_guard()

    if name in FILE_TOOLS or name in SEARCH_TOOLS:
        for key in PATH_ARG_KEYS:
            raw_path = args.get(key)
            if isinstance(raw_path, str):
                if secret_guard.is_secret_env_path(raw_path):
                    return ("deny", f"시크릿 파일(`{Path(raw_path).name}`) 직접 접근은 금지되어 있습니다.")
                if secret_guard.is_protected_git_meta_path(raw_path):
                    return ("deny", "`.git/config` · `.git/hooks` 직접 읽기/수정은 금지되어 있습니다.")

        if name in WRITE_TOOLS:
            all_text = "\n".join(_collect_all_strings(args))
            hits = secret_guard.find_secrets_in_text(all_text)
            if hits:
                return ("deny", f"파일에 실제 시크릿 패턴({', '.join(hits)})을 기록할 수 없습니다.")

        if name in SEARCH_TOOLS:
            query = str(args.get("Query") or args.get("query") or "")
            hits = secret_guard.find_secrets_in_text(query)
            if hits:
                return ("deny", f"검색 쿼리에 실제 시크릿 패턴({', '.join(hits)})이 포함될 수 없습니다.")
        return ("allow", "")

    if name == "run_command":
        cmd = str(args.get("CommandLine") or args.get("command") or "")
        return secret_guard.check_shell_command(cmd)

    return ("allow", "")


def main() -> int:
    if hasattr(signal, "SIGALRM"):
        signal.signal(signal.SIGALRM, _on_timeout)
        signal.alarm(WATCHDOG_SECONDS)
    try:
        raw = sys.stdin.read()
        data = json.loads(raw) if raw.strip() else {}
        if not isinstance(data, dict):
            return emit("deny", "PreToolUse JSON 형식 오류(fail-closed).")
        decision, reason = evaluate(data)
        return emit(decision, reason)
    except Exception as exc:
        return emit("deny", f"PreToolUse 훅 내부 오류로 안전 차단했습니다({exc}).")


if __name__ == "__main__":
    sys.exit(main())
