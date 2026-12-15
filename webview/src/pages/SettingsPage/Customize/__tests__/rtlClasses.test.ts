import { describe, it, expect } from 'vitest';

/**
 * The source of the four Customize tabs and the Sponsor tab, tests excluded: `..` is Customize/,
 * `../../Sponsor` the Sponsor tab. Read through Vite, as the test setup has no Node types.
 */
const SOURCES = import.meta.glob(['../**/*.{ts,tsx,css}', '../../Sponsor/**/*.{ts,tsx,css}', '!**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Physical-direction utilities. They do not flip for ar and fa; the logical ms-, me-, ps-, pe-, start-, end-, text-start and text-end do. */
const PHYSICAL = /(?<![A-Za-z0-9_-])(?:-?(?:ml|mr|pl|pr|left|right)-[A-Za-z0-9[]|text-(?:left|right)(?![A-Za-z0-9-]))/g;

/** Comments may say "right-hand"; only code counts. A `//` inside a URL is not a comment (it is not preceded by whitespace). */
const withoutComments = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

describe('DW-3.5 no physical left/right classes in the Customize tabs or the Sponsor tab', () => {
  const files = Object.keys(SOURCES);

  it('finds the files it is meant to check (a wrong path would pass vacuously)', () => {
    expect(files.length).toBeGreaterThan(30);
    expect(files).toContain('../Hooks/HookForm.tsx');
    expect(files).toContain('../../Sponsor/TestSponsorToggle.tsx');
  });

  it('uses none of ml- mr- pl- pr- left- right- text-left text-right', () => {
    const offences = files.flatMap((file) =>
      [...withoutComments(SOURCES[file]).matchAll(PHYSICAL)].map((m) => `${file}: ${m[0]}`),
    );
    expect(offences).toEqual([]);
  });

  it('the pattern itself catches each forbidden class and leaves the logical ones alone', () => {
    const hit = (s: string) => s.match(PHYSICAL)?.[0];
    for (const bad of ['ml-2', 'mr-3', 'pl-4', 'pr-1', 'left-0', 'right-2', 'text-left', 'text-right', '-ml-1', 'sm:pl-2']) {
      expect(hit(`className="x ${bad} y"`), bad).toBeTruthy();
    }
    for (const ok of ['ms-2', 'me-3', 'ps-4', 'pe-1', 'start-0', 'end-2', 'text-start', 'text-end', 'pb-4', 'rtl:-translate-x-6', 'text-text-primary', 'bg-surface-pressed']) {
      expect(hit(`className="x ${ok} y"`), ok).toBeUndefined();
    }
  });
});
