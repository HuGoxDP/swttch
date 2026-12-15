import { describe, it, expect } from 'vitest';
import { resources } from '@/i18n/config';

type Bundle = Record<string, unknown>;
const at = (root: Bundle, path: string): unknown => path.split('.').reduce<unknown>((acc, part) => (acc as Bundle | undefined)?.[part], root);

/** Strings the Customize tabs and the Sponsor test switch added for their error and disconnected states; `{{error}}` must survive translation. */
/** `keepsEnglish`: locales whose own word for the thing is the English one ("Prompt" is borrowed in de, es, fr and pt). */
const NEW_KEYS: Array<{ key: string; placeholders: string[]; keepsEnglish?: string[] }> = [
  { key: 'customize.notConnected', placeholders: [] },
  { key: 'customize.saveFailed', placeholders: ['{{error}}'] },
  { key: 'customize.hooks.notFound', placeholders: [] },
  { key: 'customize.hooks.loadFailed', placeholders: ['{{error}}'] },
  { key: 'customize.hooks.disableAll.scope', placeholders: [] },
  { key: 'customize.hooks.disableAll.source', placeholders: ['{{source}}'] },
  { key: 'customize.hooks.disableAll.managed', placeholders: [] },
  { key: 'customize.plugins.availableFailed', placeholders: ['{{error}}'] },
  { key: 'sponsor.testSwitch.failed', placeholders: ['{{error}}'] },
  // Phase 3: look and accessibility.
  { key: 'customize.hooks.type.command', placeholders: [] },
  { key: 'customize.hooks.type.prompt', placeholders: [], keepsEnglish: ['de', 'es', 'fr', 'pt'] },
  { key: 'customize.hooks.showMore', placeholders: [] },
  { key: 'customize.hooks.showLess', placeholders: [] },
  { key: 'customize.hooks.form.saving', placeholders: [] },
  { key: 'customize.hooks.form.unreadableScope', placeholders: [] },
  { key: 'customize.plugins.clearSearch', placeholders: [] },
  { key: 'customize.plugins.installNote', placeholders: [] },
  { key: 'sponsor.testSwitch.label', placeholders: [] },
  { key: 'sponsor.testSwitch.description', placeholders: [] },
];

describe('Customize error-state strings', () => {
  it('DW_2_9 all 12 locales carry every new string, with its placeholders', () => {
    const locales = Object.entries(resources);
    expect(locales.map(([l]) => l).sort()).toEqual(['ar', 'de', 'en', 'es', 'fa', 'fr', 'ja', 'ko', 'pt', 'ru', 'zh', 'zh-TW']);
    for (const [locale, bundle] of locales) {
      for (const { key, placeholders } of NEW_KEYS) {
        const value = at(bundle.settings as Bundle, key);
        expect(typeof value, `${locale} ${key}`).toBe('string');
        expect(value, `${locale} ${key}`).toBeTruthy();
        for (const p of placeholders) expect(value, `${locale} ${key} keeps ${p}`).toContain(p);
      }
    }
  });

  it('DW_2_9 the non-English strings are translated, not copies of the English text', () => {
    const en = resources.en.settings as Bundle;
    for (const [locale, bundle] of Object.entries(resources)) {
      if (locale === 'en') continue;
      for (const { key, keepsEnglish } of NEW_KEYS) {
        if (keepsEnglish?.includes(locale)) continue;
        expect(at(bundle.settings as Bundle, key), `${locale} ${key}`).not.toBe(at(en, key));
      }
    }
  });

  it('the disableAll description no longer claims a fixed user-settings target (the scope is picked)', () => {
    const en = at(resources.en.settings as Bundle, 'customize.hooks.disableAll.description') as string;
    expect(en).not.toMatch(/user settings/i);
  });
});

describe('Phase 3 string housekeeping', () => {
  it('the strings the restyle made unused are gone from every locale', () => {
    const gone = ['customize.outputStyles.listLabel', 'customize.outputStyles.active', 'customize.tokenBudget.refresh', 'sponsor.testSwitch.on', 'sponsor.testSwitch.off', 'sponsor.testSwitch.revoke', 'sponsor.testSwitch.grant'];
    for (const [locale, bundle] of Object.entries(resources)) {
      for (const key of gone) expect(at(bundle.settings as Bundle, key), `${locale} ${key}`).toBeUndefined();
    }
  });

  it('the install note names the CLI command in every locale, so it can be copied', () => {
    for (const [locale, bundle] of Object.entries(resources)) {
      expect(at(bundle.settings as Bundle, 'customize.plugins.installNote'), locale).toContain('claude plugin install');
    }
  });
});
