#!/usr/bin/env python3
"""Lightweight deterministic harness consistency linter for OwnRead.

Verifies:
  1. `.agents/hooks.json` schema, script existence, `PreToolUse` `"*"` matcher, and timeout > watchdog (8s).
  2. `tools/githooks/pre-commit` exists and is executable.
  3. Context budget: `AGENTS.md` stays concise, zero `always_on` rules in `.agents/rules/*.md`,
     and `trigger: glob` rules declare `globs:`.
  4. Reference integrity across `AGENTS.md`, `PRODUCT.md`, and `.agents/**`:
     - Relative markdown links (outside code fences & inline backticks) resolve to real files.
     - Backticked concrete repo paths exist on disk.
     - Named subagent & skill references (`reviewer`, `ux-critic`, `architect-challenger`, `/release`, etc.) resolve to real files.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import shlex
import sys

AGENTS_MD_WARN_BYTES = 6144
AGENTS_MD_WARN_LINES = 55
PRE_TOOL_WATCHDOG_SECONDS = 8

FRONTMATTER_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|\Z)", re.DOTALL)
MD_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
BACKTICK_RE = re.compile(r"`([^`\n]+)`")
SKILL_REF_RE = re.compile(r"(?:스킬\s+`([a-z0-9][a-z0-9_-]*)`|`/([a-z0-9][a-z0-9_-]*)`)")
AGENT_REF_RE = re.compile(
    r"(?:서브에이전트\s+`([a-z0-9][a-z0-9_-]*)`|`([a-z0-9][a-z0-9_-]*)`\s*(?:서브에이전트|로\b|으로\b))"
)

BUILTIN_SKILLS = frozenset({
    "a11y-debugging",
    "agy-customizations",
    "antigravity-guide",
    "automation",
    "chrome-devtools",
    "conversations",
    "cookie-debugging",
    "debug-optimize-lcp",
    "find-skills",
    "gemini-api-cli",
    "gemini-api-dev",
    "gemini-live-api-dev",
    "gemini-omni-flash-api",
    "generative_ui",
    "genie-4-live-world",
    "mcp-app-development",
    "memory-leak-debugging",
    "migrate-agent-settings",
    "migrate-workflows",
    "plugin",
    "retrieving-developer-knowledge",
    "run-workflow",
    "troubleshooting",
    "ui-plugin-navigation",
})
BUILTIN_SLASH_COMMANDS = frozenset({
    "goal",
    "compact",
    "schedule",
    "browser",
    "plan",
    "grill-me",
    "teamwork",
    "learn",
    "boost",
})
BUILTIN_AGENTS = frozenset({"self", "research", "browser", "image-generator"})

KNOWN_REPO_PREFIXES = (
    ".agents/",
    ".github/",
    "src/",
    "tools/",
    "tests/",
    "public/",
    "benchmarks/",
)
KNOWN_ROOT_FILES = frozenset({
    "AGENTS.md",
    "PRODUCT.md",
    "README.md",
    "README.ko.md",
    "PRIVACY.md",
    "CONTRIBUTING.md",
    "package.json",
    "wxt.config.ts",
    "eslint.config.mjs",
    "vitest.config.ts",
    "tsconfig.json",
})
PLACEHOLDER_CHARS = ("<", ">", "*", "{", "}", "…", "...", "$", "?", "[", "]")
IGNORED_PATH_PREFIXES = (".output/", ".wxt/", ".git/", "node_modules/")


@dataclass(frozen=True)
class Issue:
    severity: str  # "error" | "warn"
    file: str
    message: str
    fix: str

    def format(self) -> str:
        tag = "ERROR" if self.severity == "error" else "WARN "
        return f"[{tag}] {self.file}: {self.message} — {self.fix}"


def _strip_code_fences(text: str) -> str:
    out: list[str] = []
    in_fence = False
    for line in text.splitlines():
        if line.lstrip().startswith(("```", "~~~")):
            in_fence = not in_fence
            out.append("")
            continue
        out.append("" if in_fence else line)
    return "\n".join(out)


def _extract_script_token(command: str) -> str | None:
    try:
        parts = shlex.split(command)
    except ValueError:
        parts = command.split()
    if not parts:
        return None
    for tok in parts[1:] if parts[0] in ("python3", "python", "bash", "sh", "node") else parts:
        if not tok.startswith("-"):
            return tok
    return parts[-1]


def check_hooks_and_githooks(repo: Path) -> list[Issue]:
    issues: list[Issue] = []
    hooks_path = repo / ".agents/hooks.json"
    rel = ".agents/hooks.json"

    if not hooks_path.is_file():
        issues.append(Issue("error", rel, "Antigravity 훅 설정 파일이 없습니다", "`.agents/hooks.json`을 복구하세요."))
    else:
        try:
            cfg = json.loads(hooks_path.read_text(encoding="utf-8"))
            if not isinstance(cfg, dict):
                raise TypeError("root must be object")
        except (OSError, ValueError, TypeError) as exc:
            issues.append(Issue("error", rel, f"JSON 파싱 실패({exc})", "`.agents/hooks.json` 문법을 고치세요."))
            cfg = {}

        has_pre_tool_wildcard = False
        agents_dir = hooks_path.parent
        for hook_name, entry in cfg.items():
            if not isinstance(entry, dict) or entry.get("enabled") is False:
                continue
            groups = entry.get("PreToolUse")
            if not isinstance(groups, list):
                continue
            for group in groups:
                if not isinstance(group, dict):
                    continue
                matcher = str(group.get("matcher") or "")
                for handler in group.get("hooks") or []:
                    if not isinstance(handler, dict):
                        continue
                    cmd = str(handler.get("command") or "")
                    script_tok = _extract_script_token(cmd)
                    if not script_tok:
                        continue
                    script_path = (agents_dir / script_tok).resolve()
                    if not script_path.is_file():
                        issues.append(
                            Issue(
                                "error",
                                rel,
                                f"{hook_name}.PreToolUse 스크립트 누락({script_tok})",
                                "실존하는 `tools/agent-hooks/pre_tool_use.py` 경로로 맞추세요.",
                            )
                        )
                    elif "pre_tool_use.py" in script_tok and matcher == "*":
                        has_pre_tool_wildcard = True
                        timeout = handler.get("timeout", 30)
                        if isinstance(timeout, (int, float)) and timeout <= PRE_TOOL_WATCHDOG_SECONDS:
                            issues.append(
                                Issue(
                                    "error",
                                    rel,
                                    f"{hook_name}.PreToolUse timeout({timeout}s)이 내부 워치독({PRE_TOOL_WATCHDOG_SECONDS}s) 이하입니다",
                                    f"fail-open 방지를 위해 timeout을 {PRE_TOOL_WATCHDOG_SECONDS + 2}초 이상으로 설정하세요.",
                                )
                            )

        if not has_pre_tool_wildcard:
            issues.append(
                Issue(
                    "error",
                    rel,
                    '`PreToolUse`에 `"*"` 매처 훅이 연결되지 않았습니다',
                    '`matcher: "*"`로 `pre_tool_use.py`를 연결하세요.',
                )
            )

    pre_commit = repo / "tools/githooks/pre-commit"
    if not pre_commit.is_file():
        issues.append(Issue("error", "tools/githooks/pre-commit", "Git pre-commit 훅이 없습니다", "pre-commit 스크립트를 복구하세요."))
    elif not os.access(pre_commit, os.X_OK):
        issues.append(Issue("error", "tools/githooks/pre-commit", "실행 권한(+x)이 없습니다", "`chmod +x tools/githooks/pre-commit`을 실행하세요."))

    return issues


def check_context_budget(repo: Path) -> list[Issue]:
    issues: list[Issue] = []
    for req_file in ("AGENTS.md", "PRODUCT.md"):
        p = repo / req_file
        if not p.is_file():
            issues.append(Issue("error", req_file, f"루트 `{req_file}`가 없습니다", f"`{req_file}`를 복구하세요."))

    agents_md = repo / "AGENTS.md"
    if agents_md.is_file():
        raw = agents_md.read_bytes()
        lines = raw.decode("utf-8", errors="replace").splitlines()
        if len(raw) > AGENTS_MD_WARN_BYTES or len(lines) > AGENTS_MD_WARN_LINES:
            issues.append(
                Issue(
                    "warn",
                    "AGENTS.md",
                    f"상시 컨텍스트 권고 크기 초과({len(raw)} B / {len(lines)}줄)",
                    "세부 규칙은 `.agents/rules/*.md` 조건부 규칙으로 옮기세요.",
                )
            )

    rules_dir = repo / ".agents/rules"
    if rules_dir.is_dir():
        for rule in sorted(rules_dir.glob("*.md")):
            txt = rule.read_text(encoding="utf-8", errors="replace")
            rel = rule.relative_to(repo).as_posix()
            fm_match = FRONTMATTER_RE.match(txt)
            if not fm_match:
                issues.append(Issue("error", rel, "YAML frontmatter(`--- ... ---`)가 올바르지 않습니다", "문서 맨 위에 닫힌 YAML frontmatter를 추가하세요."))
                continue
            fm = fm_match.group(1)
            triggers = [
                ln.split(":", 1)[1].split("#", 1)[0].strip().strip("'\"").lower()
                for ln in fm.splitlines()
                if ln.lstrip().startswith("trigger:")
            ]
            has_globs = any(
                ln.lstrip().startswith("globs:") and ln.split(":", 1)[1].strip()
                for ln in fm.splitlines()
            )
            if not triggers:
                issues.append(Issue("error", rel, "`trigger:` 필드가 없습니다", "`trigger: glob` 또는 `trigger: model_decision`을 지정하세요."))
            elif "always_on" in triggers:
                issues.append(
                    Issue(
                        "error",
                        rel,
                        "`trigger: always_on` 규칙은 허용되지 않습니다",
                        "`glob` 또는 `model_decision`으로 바꾸고 상시 불변식만 `AGENTS.md`에 두세요.",
                    )
                )
            elif "glob" in triggers and not has_globs:
                issues.append(
                    Issue(
                        "error",
                        rel,
                        "`trigger: glob` 규칙에 `globs:` 필드가 없습니다",
                        "대상 경로 패턴을 `globs:`에 지정하세요.",
                    )
                )

    return issues


def _normalize_candidate_path(token: str) -> str | None:
    s = token.strip()
    if not s or " " in s or "\t" in s:
        return None
    if any(ch in s for ch in PLACEHOLDER_CHARS):
        return None
    if s.startswith(("http://", "https://", "file://", "/", "~")):
        return None
    s = re.sub(r"(:\d+(?:-\d+)?|#[^#]+)$", "", s)
    if not s:
        return None
    if s in KNOWN_ROOT_FILES:
        return s
    if not s.startswith(KNOWN_REPO_PREFIXES):
        return None
    if s.startswith(IGNORED_PATH_PREFIXES):
        return None
    return s.rstrip("/")


def check_references(repo: Path) -> list[Issue]:
    issues: list[Issue] = []
    skill_names = (
        {p.parent.name for p in (repo / ".agents/skills").glob("*/SKILL.md")}
        if (repo / ".agents/skills").is_dir()
        else set()
    )
    valid_skills = skill_names | BUILTIN_SKILLS | BUILTIN_SLASH_COMMANDS
    agent_names = (
        {p.stem for p in (repo / ".agents/agents").glob("*.md")}
        if (repo / ".agents/agents").is_dir()
        else set()
    )
    valid_agents = agent_names | BUILTIN_AGENTS

    targets: list[Path] = []
    for root_doc in ("AGENTS.md", "PRODUCT.md"):
        p = repo / root_doc
        if p.is_file():
            targets.append(p)
    for pattern in (
        ".agents/rules/*.md",
        ".agents/agents/*.md",
        ".agents/skills/*/SKILL.md",
    ):
        targets.extend(sorted(repo.glob(pattern)))

    for doc in targets:
        rel = doc.relative_to(repo).as_posix()
        prose = _strip_code_fences(doc.read_text(encoding="utf-8", errors="replace"))
        # Strip inline backticks before checking markdown links so inline code examples don't false-positive.
        prose_no_inline_code = BACKTICK_RE.sub("", prose)

        for href in MD_LINK_RE.findall(prose_no_inline_code):
            target_href = href.strip().split("#", 1)[0].split("?", 1)[0]
            if not target_href or target_href.startswith(("http://", "https://", "file://", "mailto:", "/")):
                continue
            if not (doc.parent / target_href).resolve().exists():
                issues.append(
                    Issue("error", rel, f"깨진 상대 링크({href})", "실존하는 경로로 수정하세요.")
                )

        for m in SKILL_REF_RE.finditer(prose):
            skill_name = next(g for g in m.groups() if g)
            if skill_name not in valid_skills:
                issues.append(
                    Issue(
                        "error",
                        rel,
                        f"존재하지 않는 스킬/슬래시 명령 참조(`{skill_name}`)",
                        "`.agents/skills/`의 실제 스킬 이름으로 맞추세요.",
                    )
                )

        for m in AGENT_REF_RE.finditer(prose):
            agent_name = next(g for g in m.groups() if g)
            # Only validate lowercase hyphenated agent identifiers
            if agent_name not in valid_agents and "-" in agent_name or agent_name in ("reviewer", "judge"):
                if agent_name not in valid_agents:
                    issues.append(
                        Issue(
                            "error",
                            rel,
                            f"존재하지 않는 서브에이전트 참조(`{agent_name}`)",
                            "`.agents/agents/`의 실제 서브에이전트 이름으로 맞추세요.",
                        )
                    )

        seen: set[str] = set()
        for token in BACKTICK_RE.findall(prose):
            cand = _normalize_candidate_path(token)
            if not cand or cand in seen:
                continue
            seen.add(cand)
            if not (repo / cand).exists():
                issues.append(
                    Issue(
                        "error",
                        rel,
                        f"존재하지 않는 저장소 경로 참조(`{cand}`)",
                        "삭제·이동된 파일이면 문서 참조를 함께 갱신하세요.",
                    )
                )

    return issues


def lint_all(repo: Path) -> list[Issue]:
    issues: list[Issue] = []
    issues.extend(check_hooks_and_githooks(repo))
    issues.extend(check_context_budget(repo))
    issues.extend(check_references(repo))
    return issues


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="OwnRead Antigravity 하네스 정합성 린터")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args(argv)
    issues = lint_all(args.repo.resolve())
    errors = [i for i in issues if i.severity == "error"]
    warns = [i for i in issues if i.severity == "warn"]
    for issue in errors + warns:
        print(issue.format())
    if errors:
        print(f"harness_lint: 실패 — 오류 {len(errors)}건 · 경고 {len(warns)}건")
        return 1
    print(f"harness_lint: 통과 — 오류 0건 · 경고 {len(warns)}건")
    return 0


if __name__ == "__main__":
    sys.exit(main())
