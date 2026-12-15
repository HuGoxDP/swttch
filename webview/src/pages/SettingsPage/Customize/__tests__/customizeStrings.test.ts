import { describe, it, expect } from 'vitest';
import { resources } from '@/i18n/config';

type Bundle = Record<string, unknown>;
const at = (root: Bundle, path: string): unknown => path.split('.').reduce<unknown>((acc, part) => (acc as Bundle | undefined)?.[part], root);

/** Strings the Customize tabs and the Sponsor test switch added for their error and disconnected states; `{{error}}` must survive translation. */
const NEW_KEYS: Array<{ key: string; placeholders: string[] }> = [
  { key: 'customize.notConnected', placeholders: [] },
  { key: 'customize.saveFailed', placeholders: ['{{error}}'] },
  { key: 'customize.hooks.notFound', placeholders: [] },
  { key: 'customize.hooks.loadFailed', placeholders: ['{{error}}'] },
  { key: 'customize.hooks.disableAll.scope', placeholders: [] },
  { key: 'customize.hooks.disableAll.source', placeholders: ['{{source}}'] },
  { key: 'customize.hooks.disableAll.managed', placeholders: [] },
  { key: 'customize.plugins.availableFailed', placeholders: ['{{error}}'] },
  { key: 'sponsor.testSwitch.failed', placeholders: ['{{error}}'] },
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
      for (const { key } of NEW_KEYS) {
        expect(at(bundle.settings as Bundle, key), `${locale} ${key}`).not.toBe(at(en, key));
      }
    }
  });

  it('the disableAll description no longer claims a fixed user-settings target (the scope is picked)', () => {
    const en = at(resources.en.settings as Bundle, 'customize.hooks.disableAll.description') as string;
    expect(en).not.toMatch(/user settings/i);
  });
});
