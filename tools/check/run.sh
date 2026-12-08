#!/bin/bash
# OwnRead 원스톱 검증 스크립트 (Genfit tools/check/run.sh 경량판)
#
#   bash tools/check/run.sh         기본 검사: typecheck · eslint · vitest · harness-lint · python-hooks
#   bash tools/check/run.sh --full  전체 검사: 기본 + Chrome MV3 / Firefox MV3 프로덕션 빌드
set -u

usage() {
  echo "Usage: bash tools/check/run.sh [--full] [--help]"
}

full=0
for arg in "$@"; do
  case "$arg" in
    --full) full=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "run.sh: 알 수 없는 인자: $arg" >&2
      usage >&2
      exit 2
      ;;
  esac
done

repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || {
  echo "run.sh: Git 저장소 루트를 찾을 수 없습니다." >&2
  exit 2
}
while IFS= read -r git_var; do
  [ -n "$git_var" ] && unset "$git_var"
done < <(git rev-parse --local-env-vars 2>/dev/null || true)

cd "$repo_root" || exit 2
[ -d node_modules ] || { echo "run.sh: node_modules가 없습니다 — pnpm install --frozen-lockfile" >&2; exit 2; }

logs=$(mktemp -d "${TMPDIR:-/tmp}/ownread-check.XXXXXX")
began=$SECONDS
keep_logs=0

cleanup() {
  local pids
  pids=$(jobs -p 2>/dev/null || true)
  if [ -n "$pids" ]; then
    kill $pids 2>/dev/null || true
    wait $pids 2>/dev/null || true
  fi
  if [ "$keep_logs" = 0 ]; then
    rm -rf "$logs"
  fi
}
trap cleanup EXIT INT TERM

step() { # step <이름> <명령…>
  local name=$1 at=$SECONDS; shift
  if "$@" >"$logs/$name.log" 2>&1; then
    echo "  통과  $name ($((SECONDS - at))초)"
  else
    echo "  실패  $name ($((SECONDS - at))초)"
    touch "$logs/$name.failed"
  fi
}

has_failures() {
  compgen -G "$logs/*.failed" >/dev/null
}

# 기본 5개 검사를 병렬 실행한다.
( step typecheck pnpm typecheck ) &
( step lint pnpm lint ) &
( step test pnpm test ) &
( step harness-lint pnpm harness:lint ) &
( step hook-tests python3 -m unittest discover -s tools/agent-hooks -p 'test_*.py' -q ) &
wait

# --full 옵션 시 기본 통과 후 Chrome/Firefox MV3 번들 빌드까지 검증한다.
if [ "$full" = 1 ] && ! has_failures; then
  step build-chrome pnpm build
  step build-firefox pnpm build:firefox
fi

if has_failures; then
  keep_logs=1
  failed_names=()
  for f in "$logs"/*.failed; do
    name=$(basename "$f" .failed)
    failed_names+=("$name")
    echo
    echo "── $name (마지막 40줄, 전체는 $logs/$name.log)"
    tail -n 40 "$logs/$name.log"
  done
  echo
  echo "검사 실패: ${failed_names[*]} — $((SECONDS - began))초"
  exit 1
fi

echo "검사 통과 — $((SECONDS - began))초"
