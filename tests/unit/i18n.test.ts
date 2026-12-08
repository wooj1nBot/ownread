import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectDefaultTargetLang, detectDefaultUiLang } from '@/core/storage/settings';
import { isAlreadyTargetLanguage } from '@/core/translator/dom-extractor';
import {
  getStylePresetDesc,
  getStylePresetName,
  STYLE_PRESETS,
  TARGET_LANGUAGES,
} from '@/core/translator/presets';
import type { UiLanguage } from '@/core/types';
import {
  formatErrorCodeMessage,
  getShortcutLabel,
  t,
  tf,
  UI_LANGUAGE_OPTIONS,
  UI_PHRASE_DICT,
} from '@/ui/i18n/messages';

const REPO_ROOT = process.cwd();

describe('Global i18n coverage (6 UI languages & 16 translation targets)', () => {
  it('supports all 16 translation target languages and detects browser locales accurately', () => {
    expect(TARGET_LANGUAGES).toHaveLength(16);

    expect(detectDefaultUiLang('ko-KR')).toBe('ko');
    expect(detectDefaultUiLang('ja-JP')).toBe('ja');
    expect(detectDefaultUiLang('zh-CN')).toBe('zh-CN');
    expect(detectDefaultUiLang('zh-TW')).toBe('zh-TW');
    expect(detectDefaultUiLang('zh-HK')).toBe('zh-TW');
    expect(detectDefaultUiLang('es-ES')).toBe('es');
    expect(detectDefaultUiLang('fr-FR')).toBe('en');

    expect(detectDefaultTargetLang('pt-BR')).toBe('pt');
    expect(detectDefaultTargetLang('it-IT')).toBe('it');
    expect(detectDefaultTargetLang('ru-RU')).toBe('ru');
    expect(detectDefaultTargetLang('vi-VN')).toBe('vi');
    expect(detectDefaultTargetLang('th-TH')).toBe('th');
    expect(detectDefaultTargetLang('id-ID')).toBe('id');
    expect(detectDefaultTargetLang('ar-SA')).toBe('ar');
    expect(detectDefaultTargetLang('hi-IN')).toBe('hi');

    // Script-based skip detection for newly added non-Latin scripts
    expect(isAlreadyTargetLanguage('Привет мир, это тест перевода.', 'ru')).toBe(true);
    expect(isAlreadyTargetLanguage('สวัสดีชาวโลก นี่คือการทดสอบ', 'th')).toBe(true);
    expect(isAlreadyTargetLanguage('مرحبا بالعالم هذا اختبار للترجمة', 'ar')).toBe(true);
    expect(isAlreadyTargetLanguage('नमस्ते दुनिया यह एक अनुवाद परीक्षण है', 'hi')).toBe(true);
    expect(isAlreadyTargetLanguage('Hello world this is English', 'ru')).toBe(false);
  });

  it('has complete symmetric parity across ja, zh-CN, zh-TW, and es UI dictionaries and Chrome _locales', () => {
    const extraLangs = ['ja', 'zh-CN', 'zh-TW', 'es'] as const;
    const baseKeys = Object.keys(UI_PHRASE_DICT.ja).sort();
    expect(baseKeys.length).toBeGreaterThan(80);

    for (const lang of extraLangs) {
      const dict = UI_PHRASE_DICT[lang];
      const langKeys = Object.keys(dict).sort();
      expect(langKeys, `Key mismatch between UI_PHRASE_DICT.ja and UI_PHRASE_DICT.${lang}`).toEqual(
        baseKeys,
      );
      for (const key of baseKeys) {
        expect(dict[key], `Empty value for "${key}" in UI_PHRASE_DICT.${lang}`).toBeTruthy();
      }
    }

    // Verify all t(), tf(), formatErrorCodeMessage(), and getShortcutLabel() across all 6 UI languages
    const allUiLangs: UiLanguage[] = UI_LANGUAGE_OPTIONS.map((o) => o.value);
    expect(allUiLangs).toEqual(['ko', 'en', 'ja', 'zh-CN', 'zh-TW', 'es']);
    for (const lang of allUiLangs) {
      expect(t(lang, '이 페이지 번역', 'Translate Page').length).toBeGreaterThan(0);
      expect(tf(lang, 'requestsCount', { n: 5 })).toContain('5');
      expect(tf(lang, 'requestsShort', { n: 5 })).toContain('5');
      expect(tf(lang, 'cachedCount', { n: 3 })).toContain('3');
      expect(tf(lang, 'savedCompact', { usd: '$0.12' })).toContain('$0.12');
      expect(tf(lang, 'savedDetail', { n: 4, usd: '$0.12' })).toContain('$0.12');
      expect(tf(lang, 'autoModel', { model: 'gemini-3.5-flash-lite' })).toContain(
        'gemini-3.5-flash-lite',
      );
      expect(tf(lang, 'providerSaved', { name: 'Gemini' })).toContain('Gemini');
      expect(tf(lang, 'switchedProvider', { name: 'OpenAI' })).toContain('OpenAI');
      expect(tf(lang, 'verifiedLatency', { ms: 120 })).toContain('120');
      expect(tf(lang, 'addedDomain', { domain: 'example.com' })).toContain('example.com');
      expect(tf(lang, 'cacheSummary', { count: '12', size: '4 KB' })).toContain('4 KB');
      expect(tf(lang, 'articleCostEstimate', { model: 'm1', cost: '$0.01' })).toContain('$0.01');
      expect(tf(lang, 'translatingProgress', { done: 3, total: 10 })).toContain('3/10');
      expect(tf(lang, 'translatedCount', { count: 8 })).toContain('8');
      expect(tf(lang, 'budgetWarningToast', { pct: 80, used: '$8.00', limit: '$10.00' })).toContain(
        '80%',
      );
      expect(tf(lang, 'translationErrorToast', { message: 'boom' })).toContain('boom');
      expect(tf(lang, 'readyWithShortcut', { shortcut: '⌥T' })).toContain('⌥T');
      expect(tf(lang, 'globalSelectionHint', { shortcut: '⌥T' })).toContain('⌥T');
      expect(tf(lang, 'hoverTranslateToggle', { key: '⌥' })).toContain('⌥');
      expect(tf(lang, 'hoverTranslateTitle', { key: '⌥' })).toContain('⌥');
      expect(tf(lang, 'hoverTranslateHint', { key: '⌥' })).toContain('⌥');
      expect(tf(lang, 'fallbackProviderToast', { name: 'Claude' })).toContain('Claude');

      expect(formatErrorCodeMessage(lang, 'NO_PROVIDER').length).toBeGreaterThan(0);
      expect(formatErrorCodeMessage(lang, 'BUDGET_EXCEEDED').length).toBeGreaterThan(0);
      expect(formatErrorCodeMessage(lang, 'UNKNOWN', 'SUMMARY_TOO_SHORT').length).toBeGreaterThan(0);

      for (const preset of Object.values(STYLE_PRESETS)) {
        expect(getStylePresetName(preset.id, lang).length).toBeGreaterThan(0);
        expect(getStylePresetDesc(preset.id, lang).length).toBeGreaterThan(0);
      }
    }

    expect(['⌥T', 'Alt+T']).toContain(getShortcutLabel('toggle'));
    expect(['⌥⇧T', 'Alt+Shift+T']).toContain(getShortcutLabel('mode'));
    expect(['⌥', 'Ctrl']).toContain(getShortcutLabel('hover'));

    // Verify all 6 Chrome Web Store _locales bundles exist with identical keys
    const chromeLocales = ['en', 'ko', 'ja', 'zh_CN', 'zh_TW', 'es'];
    const expectedKeys = [
      'extName',
      'extDescription',
      'cmdToggleTranslate',
      'cmdToggleMode',
      'menuTranslateSelection',
      'menuTogglePage',
    ];
    for (const locale of chromeLocales) {
      const filePath = path.join(REPO_ROOT, 'public', '_locales', locale, 'messages.json');
      const json = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<
        string,
        { message?: string }
      >;
      for (const k of expectedKeys) {
        expect(json[k]?.message, `Missing ${k} in _locales/${locale}/messages.json`).toBeTruthy();
      }
    }
  });

  it('verifies every static t(lang, ko, en) phrase in UI entrypoints is translated for all locales', () => {
    const uiFiles = [
      'src/entrypoints/popup/App.tsx',
      'src/entrypoints/options/App.tsx',
      'src/entrypoints/onboarding/App.tsx',
      'src/entrypoints/translator.content.ts',
      'src/ui/components/BudgetBar.tsx',
      'src/ui/shadow/overlay-manager.ts',
      'src/ui/i18n/messages.ts',
    ];

    const missing: string[] = [];
    const callRegex = /\bt\(\s*[^,]+?,\s*'([^']*)'\s*,\s*'([^']*)'\s*,?\s*\)/g;

    for (const rel of uiFiles) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      let m: RegExpExecArray | null;
      while ((m = callRegex.exec(content)) !== null) {
        const enPhrase = m[2]!;
        for (const extra of ['ja', 'zh-CN', 'zh-TW', 'es'] as const) {
          if (!UI_PHRASE_DICT[extra][enPhrase]) {
            missing.push(`${extra}: "${enPhrase}" (${rel})`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
