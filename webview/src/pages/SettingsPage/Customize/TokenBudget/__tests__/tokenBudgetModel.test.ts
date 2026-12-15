import { describe, it, expect } from 'vitest';
import fixture from '../../__tests__/context.fixture.md?raw';
import { parseContextUsage, parseTokenValue, type ContextUsage } from '@/utils/parseContextUsage';
import { ModelInfo } from '@/types/ModelInfo';
import type { CliConfigControlResponse } from '@/types/slashCommand';
import {
  buildBudget,
  effortModels,
  parseAutoCompactWindow,
  withEnvKey,
  withModelEffort,
} from '../tokenBudgetModel';

const usage = parseContextUsage(fixture) as ContextUsage;
const within5 = (actual: number, expected: number) => Math.abs(actual - expected) <= expected * 0.05;

describe('buildBudget', () => {
  it('DW_5.1 lists the fixture categories of the persistent prefix with their reported tokens', () => {
    const { categories } = buildBudget(usage);
    // The report's own numbers, typed from context.fixture.md, not derived from the parser.
    expect(categories.map((c) => [c.name, c.tokensLabel])).toEqual([
      ['System prompt', '2.7k'],
      ['System tools', '6.2k'],
      ['Custom agents', '153'],
      ['Memory files', '16k'],
      ['Skills', '10k'],
    ]);
    for (const [name, tokens] of [['System prompt', 2700], ['System tools', 6200], ['Custom agents', 153], ['Memory files', 16000], ['Skills', 10000]] as const) {
      expect(within5(categories.find((c) => c.name === name)!.tokens, tokens), name).toBe(true);
    }
  });

  it('DW_5.1 the prefix total is within 5% of /context "Tokens" line minus the conversation', () => {
    const budget = buildBudget(usage);
    // 35.2k used in the fixture, of which Messages is 10 tokens.
    expect(within5(budget.prefixTokens, 35_200 - 10)).toBe(true);
    expect(budget.prefixTokens).toBe(2700 + 6200 + 153 + 16000 + 10000);
    expect(parseTokenValue(budget.usedLabel)).toBe(35_200);
    expect(budget.windowLabel).toBe('200k');
  });

  it('leaves out Messages, Free space, the Autocompact buffer and deferred tools', () => {
    const names = buildBudget(usage).categories.map((c) => c.name);
    for (const gone of ['Messages', 'Free space', 'Autocompact buffer', 'MCP tools (deferred)', 'System tools (deferred)']) {
      expect(names).not.toContain(gone);
    }
  });

  it('drops a category whose token count is unreadable instead of counting it as 0', () => {
    const odd: ContextUsage = { ...usage, categories: [...usage.categories, { name: 'Odd', tokens: NaN, tokensLabel: '?', percent: 0 }] };
    expect(buildBudget(odd).categories.map((c) => c.name)).not.toContain('Odd');
    expect(buildBudget(odd).prefixTokens).toBe(buildBudget(usage).prefixTokens);
  });
});

describe('parseAutoCompactWindow', () => {
  it.each([
    ['150000', 150000],
    [' 100000 ', 100000],
    ['', null],
    ['   ', null],
  ])('DW_5.2 accepts %j', (text, value) => {
    expect(parseAutoCompactWindow(text)).toEqual({ ok: true, value });
  });

  it.each(['-5', '-100000', 'abc', '1e6', '150000.5', '99999', '0', '12 000', 'NaN', '99999999999999999999'])(
    'DW_5.2 rejects %j',
    (text) => {
      expect(parseAutoCompactWindow(text)).toEqual({ ok: false });
    },
  );
});

describe('withEnvKey', () => {
  it('DW_5.2 keeps the other env keys when setting the key', () => {
    expect(withEnvKey({ A: '1', B: '2' }, 'CLAUDE_CODE_SUBAGENT_MODEL', 'haiku')).toEqual({
      A: '1',
      B: '2',
      CLAUDE_CODE_SUBAGENT_MODEL: 'haiku',
    });
  });

  it.each([undefined, null, 'oops', ['x'], 5])('DW_5.2 creates env when it is %j', (env) => {
    expect(withEnvKey(env, 'CLAUDE_CODE_SUBAGENT_MODEL', 'haiku')).toEqual({ CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' });
  });

  it('does not mutate its input', () => {
    const env = { A: '1' };
    withEnvKey(env, 'B', '2');
    expect(env).toEqual({ A: '1' });
  });

  it('clearing removes only that key, and an emptied env becomes null (removed)', () => {
    expect(withEnvKey({ A: '1', K: 'x' }, 'K', '')).toEqual({ A: '1' });
    expect(withEnvKey({ K: 'x' }, 'K', null)).toBeNull();
  });
});

describe('withModelEffort', () => {
  it('sets one model and keeps the others and the entry fields', () => {
    const before = { 'claude-opus-5-5': { effortLevel: 'high', other: 1 }, 'claude-sonnet-5-5': { effortLevel: 'low' } };
    expect(withModelEffort(before, 'claude-opus-5-5', 'xhigh')).toEqual({
      'claude-opus-5-5': { effortLevel: 'xhigh', other: 1 },
      'claude-sonnet-5-5': { effortLevel: 'low' },
    });
  });

  it('creates modelSettings when missing', () => {
    expect(withModelEffort(undefined, 'claude-opus-5-5', 'low')).toEqual({ 'claude-opus-5-5': { effortLevel: 'low' } });
  });

  it('edits a dated spelling of the key instead of adding a twin', () => {
    expect(withModelEffort({ 'claude-opus-5-5-20260101': { effortLevel: 'low' } }, 'claude-opus-5-5', 'high')).toEqual({
      'claude-opus-5-5-20260101': { effortLevel: 'high' },
    });
  });

  it('clearing drops the empty entry, and an empty object becomes null', () => {
    expect(withModelEffort({ 'claude-opus-5-5': { effortLevel: 'low' }, b: { effortLevel: 'high' } }, 'claude-opus-5-5', null)).toEqual({
      b: { effortLevel: 'high' },
    });
    expect(withModelEffort({ 'claude-opus-5-5': { effortLevel: 'low' } }, 'claude-opus-5-5', null)).toBeNull();
  });
});

describe('effortModels', () => {
  const cr = (models: unknown[]) =>
    ({ response: { response: { models: ModelInfo.fromList(models) } } }) as unknown as CliConfigControlResponse;

  it('lists models that take an effort level with the documented levels only', () => {
    const result = effortModels(
      cr([
        { value: 'opus', resolvedModel: 'claude-opus-5-5[1m]', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] },
        { value: 'haiku', resolvedModel: 'claude-haiku-5', supportsEffort: false },
        { value: 'dup', resolvedModel: 'claude-opus-5-5', supportsEffort: true, supportedEffortLevels: ['low'] },
        { value: 'alias', resolvedModel: 'opusplan', supportsEffort: true, supportedEffortLevels: ['low'] },
      ]),
    );
    expect(result).toEqual([{ model: 'claude-opus-5-5', levels: ['low', 'medium', 'high', 'xhigh'] }]);
  });

  it('is empty without a control response', () => {
    expect(effortModels(null)).toEqual([]);
  });
});
