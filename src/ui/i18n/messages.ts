import type { ProviderErrorCode, UiLanguage } from '@/core/types';
import { tf, UI_LANGUAGE_OPTIONS, UI_PHRASE_DICT } from './translations';

export { tf, UI_LANGUAGE_OPTIONS, UI_PHRASE_DICT };

export function t(lang: UiLanguage, ko: string, en: string): string {
  if (lang === 'ko') return ko;
  if (lang === 'en') return en;
  return UI_PHRASE_DICT[lang][en] ?? en;
}

export function formatErrorCodeMessage(
  lang: UiLanguage,
  code?: ProviderErrorCode,
  rawMessage?: string,
): string {
  if (rawMessage === 'SUMMARY_TOO_SHORT') {
    return t(
      lang,
      '이 페이지에는 요약할 본문 텍스트가 충분하지 않습니다.',
      'Not enough readable article text on this page to summarize.',
    );
  }
  switch (code) {
    case 'NO_PROVIDER':
      return t(
        lang,
        '아직 AI 제공사가 연결되지 않았습니다. 초기 설정을 먼저 완료해 주세요.',
        'No AI provider is configured yet. Please complete setup first.',
      );
    case 'INVALID_KEY':
      return t(
        lang,
        'API 키가 올바르지 않거나 권한이 없습니다. 키 앞뒤 공백 없이 정확히 복사했는지 확인해 주세요.',
        'Invalid API key or insufficient permissions. Please verify you copied the full key.',
      );
    case 'QUOTA_EXCEEDED':
      return t(
        lang,
        'API 크레딧 잔액이 부족하거나 결제 설정이 아직 활성화되지 않았습니다. 구독 크레딧 수령(Claim) 단계를 확인해 주세요.',
        'API credits exhausted or billing not activated yet. Please check your credit claim step.',
      );
    case 'RATE_LIMITED':
      return t(
        lang,
        '요청 속도 제한(429)에 도달했습니다. 잠시 후 자동으로 다시 시도하거나 무료 티어 속도를 기다려 주세요.',
        'Rate limit (429) reached. Please wait a moment and try again.',
      );
    case 'MODEL_NOT_FOUND':
      return t(
        lang,
        '선택한 모델 ID에 접근할 수 없습니다. 설정에서 기본 모델로 변경하거나 모델 ID를 확인해 주세요.',
        'Selected model ID is unavailable for this key. Check your model selection in Options.',
      );
    case 'BUDGET_EXCEEDED':
      return t(
        lang,
        '설정한 월간 안전 예산 상한에 도달해 번역을 자동 중지했습니다.',
        'Monthly safety budget cap reached. Translation paused automatically.',
      );
    case 'NETWORK':
      return t(
        lang,
        '네트워크 연결에 실패했습니다. 인터넷 연결이나 방화벽 상태를 확인해 주세요.',
        'Network error. Please check your internet connection.',
      );
    default:
      return (
        rawMessage ||
        t(lang, '알 수 없는 오류가 발생했습니다.', 'An unexpected error occurred.')
      );
  }
}

export function formatUsd(amount: number): string {
  if (amount === 0) return '$0.00';
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(2)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Returns OS-native keyboard shortcut glyphs:
 * - `toggle`: `⌥T` on macOS, `Alt+T` elsewhere
 * - `mode`: `⌥⇧T` on macOS, `Alt+Shift+T` elsewhere
 * - `hover`: `⌥` on macOS, `Ctrl` elsewhere (zero browser-menu conflict on Windows/Linux)
 */
export function getShortcutLabel(kind: 'toggle' | 'mode' | 'hover' = 'toggle'): string {
  const isMac =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`);
  if (kind === 'mode') {
    return isMac ? '⌥⇧T' : 'Alt+Shift+T';
  }
  if (kind === 'hover') {
    return isMac ? '⌥' : 'Ctrl';
  }
  return isMac ? '⌥T' : 'Alt+T';
}
