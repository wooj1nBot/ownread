#!/usr/bin/env python3
"""Lightweight fail-closed secret & safety policy engine for OwnRead.

Shared by:
  - `.agents/hooks.json` (`tools/agent-hooks/pre_tool_use.py`)
  - `tools/githooks/pre-commit` (`--check-staged`)
"""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import subprocess
import sys

ALLOWED_ENV_NAMES = frozenset({".env.example", ".env.sample", ".env.template"})

# Patterns calibrated for real production credentials (using lookarounds so underscore prefixes
# and hyphen-terminated keys are caught while short unit-test fixtures never false-positive).
SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Google/Gemini API key", re.compile(r"(?<![A-Za-z0-9])AIzaSy[0-9A-Za-z_-]{30,}(?![A-Za-z0-9_-])")),
    ("OpenAI API key", re.compile(r"(?<![A-Za-z0-9])sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}(?![A-Za-z0-9_-])")),
    ("Anthropic API key", re.compile(r"(?<![A-Za-z0-9])sk-ant-(?:api\d{2}|admin\d{2})-[A-Za-z0-9_-]{40,}(?![A-Za-z0-9_-])")),
    ("Groq API key", re.compile(r"(?<![A-Za-z0-9])gsk_[A-Za-z0-9]{40,}(?![A-Za-z0-9_-])")),
    ("GitHub token", re.compile(r"(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{36,}(?![A-Za-z0-9_-])")),
    ("Private key block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----")),
)

DUMMY_MARKERS = ("1234567890", "testkey", "example", "placeholder", "xxxxxxxx")

# Shell patterns that access secret .env files, dump env secrets, or bypass git hooks
SHELL_DENY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "로컬 시크릿 파일(.env) 직접 읽기·출력·스테이징은 금지되어 있습니다.",
        re.compile(
            r"(?:^|[\s\"'/=:(,<|&;])\.env(?!(?:\.(?:example|sample|template))(?=$|[\s\"',;):>|&]))(?:[.*?\w-]*)",
            re.IGNORECASE,
        ),
    ),
    (
        "API 키 환경변수 출력(printenv/env/echo)은 금지되어 있습니다.",
        re.compile(
            r"(?:\b(?:GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|OPENROUTER_API_KEY|GROQ_API_KEY|DEEPSEEK_API_KEY)\b"
            r"|(?<![A-Za-z0-9_.-])\bprintenv\b"
            r"|(?:^|[|&;(])\s*env(?:\s*(?:$|[|&;)])|\s+-[0u]\b)"
            r"|\bexport\s+-p\b)",
        ),
    ),
    (
        "Git 훅 우회(--no-verify / commit -n / core.hooksPath 변경)는 금지되어 있습니다.",
        re.compile(
            r"(?:--no-verify\b|\bgit\b.*\bcommit\b.*\s-[a-zA-Z]*n\b|\bcore\.hooksPath\b)",
        ),
    ),
)

# Irreversible or remote publishing operations requiring explicit user confirmation
SHELL_ASK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "원격 푸시(git push)는 사용자 명시 승인 후에만 실행합니다.",
        re.compile(r"\bgit\b(?:\s+-\S+(?:\s+\S+)?)*\s+push\b"),
    ),
    (
        "GitHub 릴리스 생성·수정은 사용자 명시 승인 후에만 실행합니다.",
        re.compile(r"\bgh\s+release\s+(?:create|delete|edit|upload)\b"),
    ),
    (
        "태그 생성·삭제(git tag)는 릴리스 승인 후에만 실행합니다.",
        re.compile(r"\bgit\b(?:\s+-\S+(?:\s+\S+)?)*\s+tag\s+(?!-l\b|--list\b)\S+"),
    ),
    (
        "되돌리기 어려운 git reset --hard / clean -f 명령은 사용자 확인이 필요합니다.",
        re.compile(r"\bgit\b.*\b(?:reset\s+--hard|clean\s+-[a-zA-Z]*f)"),
    ),
)


def is_secret_env_path(raw_path: str) -> bool:
    """Returns True if the path targets a real .env secret file (excluding .env.example)."""
    if not raw_path:
        return False
    name = Path(raw_path.strip()).name.lower()
    if name in ALLOWED_ENV_NAMES:
        return False
    return name == ".env" or name.startswith(".env.")


def is_protected_git_meta_path(raw_path: str) -> bool:
    norm = raw_path.replace("\\", "/")
    return bool(re.search(r"(?:^|/)\.git/(?:config|hooks(?:/|$)|HEAD$)", norm))


def find_secrets_in_text(text: str) -> list[str]:
    hits: list[str] = []
    for label, pat in SECRET_PATTERNS:
        for match in pat.finditer(text):
            val = match.group(0).lower()
            if any(marker in val for marker in DUMMY_MARKERS):
                continue
            hits.append(label)
            break
    return hits


def check_shell_command(cmd: str) -> tuple[str, str]:
    """Returns ('allow' | 'deny' | 'force_ask', reason)."""
    if not cmd.strip():
        return ("allow", "")

    for reason, pat in SHELL_DENY_PATTERNS:
        if pat.search(cmd):
            return ("deny", reason)

    secret_hits = find_secrets_in_text(cmd)
    if secret_hits:
        return ("deny", f"명령어에 실제 시크릿 패턴({', '.join(secret_hits)})이 포함되어 차단했습니다.")

    for reason, pat in SHELL_ASK_PATTERNS:
        if pat.search(cmd):
            return ("force_ask", reason)

    return ("allow", "")


def check_staged(repo_root: Path) -> list[str]:
    """Inspects git index for staged secret files or real API key patterns in added lines."""
    errors: list[str] = []

    names_res = subprocess.run(
        ["git", "-C", str(repo_root), "diff", "--cached", "--name-only", "--diff-filter=ACMR"],
        capture_output=True,
        text=True,
        check=False,
    )
    if names_res.returncode != 0:
        return [f"git diff --cached 실행 실패: {names_res.stderr.strip()}"]

    staged_files = [ln.strip() for ln in names_res.stdout.splitlines() if ln.strip()]
    for rel in staged_files:
        if is_secret_env_path(rel):
            errors.append(f"시크릿 파일 스테이징 차단: `{rel}` (`.env.example`만 커밋 가능합니다)")

    diff_res = subprocess.run(
        ["git", "-C", str(repo_root), "diff", "--cached", "--unified=0"],
        capture_output=True,
        text=True,
        errors="replace",
        check=False,
    )
    if diff_res.returncode != 0:
        return [f"git diff --cached 내용 검사 실패: {diff_res.stderr.strip()}"]

    current_file = ""
    for line in diff_res.stdout.splitlines():
        if line.startswith("+++ b/"):
            current_file = line[6:]
            continue
        if line.startswith("+") and not line.startswith("+++"):
            hits = find_secrets_in_text(line[1:])
            if hits:
                errors.append(
                    f"실제 시크릿 패턴 감지({', '.join(hits)}) — 파일: `{current_file or '(unknown)'}`"
                )

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="OwnRead staged secret checker")
    parser.add_argument("--check-staged", type=Path, help="Check staged files in repo path")
    args = parser.parse_args(argv)

    if args.check_staged is not None:
        errs = check_staged(args.check_staged.resolve())
        if errs:
            print("BLOCKED by OwnRead pre-commit secret guard:", file=sys.stderr)
            for err in errs:
                print(f"  - {err}", file=sys.stderr)
            return 1
        return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
