#!/usr/bin/env python3
"""Unit tests for OwnRead agent security hooks and harness integrity linter."""

from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

HOOKS_DIR = Path(__file__).resolve().parent
REPO_ROOT = HOOKS_DIR.parent.parent
sys.path.insert(0, str(HOOKS_DIR))
sys.path.insert(0, str(REPO_ROOT / "tools" / "dev"))

import secret_guard  # noqa: E402
import harness_lint  # noqa: E402


def run_pre_tool_use(payload: str) -> dict[str, str]:
    proc = subprocess.run(
        [sys.executable, str(HOOKS_DIR / "pre_tool_use.py")],
        input=payload,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Hook must exit 0 (got {proc.returncode}): {proc.stderr}"
    return json.loads(proc.stdout.strip())


class SecretGuardTests(unittest.TestCase):
    def test_blocks_dotenv_read_variants_and_allows_templates(self) -> None:
        blocked = [
            "cat .env",
            "cat <.env",
            "cat .env.local",
            "cat .env*",
            "cat .env.example.local",
            "head /Users/me/project/.env.production",
            "grep KEY .env",
        ]
        for cmd in blocked:
            with self.subTest(cmd=cmd):
                decision, _ = secret_guard.check_shell_command(cmd)
                self.assertEqual(decision, "deny", f"Expected deny: {cmd}")

        allowed = [
            "cat .env.example",
            "cat .env.sample",
            "cat .env.template",
            "ls -la src/",
            "env NODE_ENV=test pnpm test",
        ]
        for cmd in allowed:
            with self.subTest(cmd=cmd):
                decision, _ = secret_guard.check_shell_command(cmd)
                self.assertEqual(decision, "allow", f"Unexpected block: {cmd}")

    def test_blocks_env_dumps_and_hook_bypass_and_asks_on_release_commands(self) -> None:
        blocked = [
            "printenv",
            "env",
            "ls && env | grep KEY",
            "export -p",
            "echo $OPENAI_API_KEY",
            "echo ${GROQ_API_KEY}",
            "echo $OPENROUTER_API_KEY",
            "echo $DEEPSEEK_API_KEY",
            "git commit -n -m 'bypass'",
            "git commit -am 'x' --no-verify",
            "git config core.hooksPath /tmp/empty",
        ]
        for cmd in blocked:
            with self.subTest(cmd=cmd):
                decision, _ = secret_guard.check_shell_command(cmd)
                self.assertEqual(decision, "deny", f"Expected deny: {cmd}")

        asked = [
            "git push origin main",
            "gh release create v1.2.0",
            "git tag v1.2.0",
        ]
        for cmd in asked:
            with self.subTest(cmd=cmd):
                decision, _ = secret_guard.check_shell_command(cmd)
                self.assertEqual(decision, "force_ask", f"Expected force_ask: {cmd}")

    def test_detects_real_looking_secrets_and_ignores_test_placeholders(self) -> None:
        real_looking = [
            ("AIzaSy" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456-"),
            ("sk-proj-" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
            ("sk-ant-api03-" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
            ("sk-ant-admin01-" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
            ("gsk_" + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
            ("-----BEGIN " + "ENCRYPTED PRIVATE KEY-----"),
        ]
        for token in real_looking:
            with self.subTest(token=token[:16]):
                self.assertGreater(len(secret_guard.find_secrets_in_text(token)), 0)

        safe_fixtures = [
            "AIzaSyTest1234567890abcdefghijk",
            "sk-proj-testkey1234567890abcdefghijklmno12345",
            "sk-ant-api03-example1234567890abcdefghijklmno12345",
        ]
        for fixture in safe_fixtures:
            with self.subTest(fixture=fixture):
                self.assertEqual(secret_guard.find_secrets_in_text(fixture), [])


class PreToolUseHookTests(unittest.TestCase):
    def test_blocks_secrets_in_nested_write_payload_fields(self) -> None:
        secret = "gsk_" + "ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210wxyz"
        payload = json.dumps(
            {
                "toolCall": {
                    "name": "multi_replace_file_content",
                    "args": {
                        "TargetFile": "/Users/wujin/Project/ownread/src/demo.ts",
                        "ReplacementChunks": [
                            {"ReplacementContent": f'const k = "{secret}";'},
                        ],
                    },
                }
            }
        )
        res = run_pre_tool_use(payload)
        self.assertEqual(res.get("decision"), "deny")

    def test_blocks_dotenv_in_search_tools_and_git_config_writes(self) -> None:
        search_payload = json.dumps(
            {
                "toolCall": {
                    "name": "grep_search",
                    "args": {
                        "SearchPath": "/Users/wujin/Project/ownread/.env.local",
                        "Query": "KEY",
                    },
                }
            }
        )
        self.assertEqual(run_pre_tool_use(search_payload).get("decision"), "deny")

        git_cfg_payload = json.dumps(
            {
                "toolCall": {
                    "name": "edit_file",
                    "args": {
                        "Path": "/Users/wujin/Project/ownread/.git/config",
                        "Replacement": "",
                    },
                }
            }
        )
        self.assertEqual(run_pre_tool_use(git_cfg_payload).get("decision"), "deny")

    def test_fails_closed_on_malformed_json_and_allows_safe_call(self) -> None:
        self.assertEqual(run_pre_tool_use("{not-valid-json").get("decision"), "deny")

        ok_payload = json.dumps(
            {
                "toolCall": {
                    "name": "read_file",
                    "args": {"Path": "/Users/wujin/Project/ownread/package.json"},
                }
            }
        )
        self.assertEqual(run_pre_tool_use(ok_payload).get("decision"), "allow")


class HarnessLintTests(unittest.TestCase):
    def test_repository_harness_passes_integrity_lint(self) -> None:
        self.assertEqual(harness_lint.main([]), 0)


if __name__ == "__main__":
    unittest.main()
