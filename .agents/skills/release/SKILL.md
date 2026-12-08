---
name: release
description: OwnRead의 테스트 · Chrome/Firefox 빌드 · 버전 범프 · GitHub 릴리스를 수행한다. 사용자가 명시적으로 릴리스를 지시할 때만 실행한다. 모델이 스스로 호출하지 않는다.
disable-model-invocation: true
---

# OwnRead 릴리스 (`/release` 전용)

사용자가 릴리스를 명시적으로 지시했을 때만 실행한다.

## 절차

1. **전체 검증 실행**:
   - `bash tools/check/run.sh --full` 실행 (typecheck · eslint · vitest · harness-lint · Chrome/Firefox 빌드).
   - 하나라도 실패하면 즉시 중단하고 원인을 보고한다.
2. **시크릿 · 작업 트리 확인**:
   - `git status --short`로 `.env`나 불필요한 임시 파일이 없는지 확인한다.
   - 로컬 Git 훅(`git config core.hooksPath`)이 `tools/githooks`인지 확인한다.
3. **버전 및 릴리스 계획 보고**:
   - `package.json` 현재 버전 → 목표 버전(예: `1.0.0` → `1.1.0`), 포함 커밋/변경 요약, 태그(`vX.Y.Z`)를 사용자에게 확인받는다.
4. **커밋 · 태그 · 푸시 (승인 후)**:
   - `package.json` 버전 갱신 → 커밋 → `git push origin main` → `git tag vX.Y.Z` → `git push origin vX.Y.Z`.
   - GitHub Actions `.github/workflows/ci.yml`과 `.github/workflows/release.yml` 실행 결과를 `gh run list` / `gh release view vX.Y.Z`로 확인한다.
5. **결과 보고**:
   - 통과한 검사 목록, GitHub 릴리스 URL, Chrome/Firefox unpacked 빌드 경로(`.output/chrome-mv3`, `.output/firefox-mv3`)를 보고한다.
