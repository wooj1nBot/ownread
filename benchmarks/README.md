# OwnRead Agentic Translation Benchmark

온디바이스 모델 없이 **순수 클라우드 AI API** 환경에서 번역 비용·속도·품질(용어 일관성 · 인라인 태그 보존 · 블라인드 품질 점수)을 정량 비교하기 위한 실험 하네스입니다.

## 1. 빠른 시작 (키 1개만 있어도 실행 가능)

```bash
cp .env.example .env
# .env에 보유 중인 API 키 1개 이상 입력 (GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY)
```

`.env`에 입력된 제공사만 자동으로 실행됩니다.

```bash
# 오프라인 드라이런 (API 키 없이 전체 파이프라인 동작 확인)
pnpm bench:dry

# 실제 API로 비용·속도·결정론적 지표 측정 (Judge 제외, 매우 저렴)
pnpm bench

# 블라인드 LLM-as-a-Judge 품질 채점까지 포함
pnpm bench:judge

# 특정 아티클·전략만 빠르게 비교
pnpm bench -- --article=systems-sync --strategies=S0,S2,S3,S4 --judge

# 특정 제공사만 실행
pnpm bench -- --provider=gemini --judge
```

## 2. 비교 전략 (5종)

| 전략 ID | 설명 | 검증 가설 |
| :--- | :--- | :--- |
| `S0_baseline_fast` | 현재 v1 기본 방식 (경량 모델, JSON 배치) | 최저 비용 기준선 |
| `S1_baseline_quality` | 전 문단 상위 모델 | 최고 품질·최고 비용 상한선 |
| `S2_scout_glossary` | 1회 Page Scout(도메인·어조·용어집 추출) + Prompt Cache 고정 Prefix + 경량 모델 | **1/10 이하 비용으로 S1에 근접하는 일관성·품질 달성 여부** |
| `S3_cascade_qe` | `S2` + 비용 0원 로컬 QE 게이트 → 플래그된 10~25% 문단만 상위 모델 1배치 교정 | **캐시 안 깨고 어려운 문단만 핀셋 보정 시 비용/품질 파레토 개선** |
| `S4_compact_format` | `S2` + 경량 구분자 출력(`@@id@@ text`, 누락 시 JSON 폴백) | **비싼 출력 토큰 12~18% 추가 절감 여부** |

## 3. 데이터셋 (3개 장르 · 30문단)
- `systems-sync`: 분산/로컬 우선 시스템 기술 블로그 (코드·링크 마커 + 반복 기술 용어 5종)
- `reasoning-compute`: AI 추론 비용 연구 에세이 (복잡한 학술 복문 + 반복 개념 5종)
- `pay-once-software`: 테크 뉴스·칼럼 (관용구·인용문·풍자 뉘앙스 + 핵심 키워드 4종)

실행 결과는 콘솔 요약표와 함께 `benchmarks/results/<timestamp>-report.md`(전략별 원문·번역 대조 샘플 포함) 및 JSON 파일로 저장됩니다.
