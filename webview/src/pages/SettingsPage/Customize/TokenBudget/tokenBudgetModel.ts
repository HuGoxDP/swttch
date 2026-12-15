import { canonicalModelName } from '@/types/effort';
import type { CliConfigControlResponse } from '@/types/slashCommand';
import type { ContextUsage } from '@/utils/parseContextUsage';

/** One row of the persistent-prefix breakdown. */
export interface BudgetCategory {
  name: string;
  tokens: number;
  /** The label as the CLI printed it ("2.7k"), shown as is. */
  tokensLabel: string;
  percent: number;
}

export interface TokenBudget {
  /** What every request carries before the first message: the sum of {@link categories}. */
  prefixTokens: number;
  categories: BudgetCategory[];
  /** The report's own "Tokens: used / window" line, kept for the footer. */
  usedLabel: string;
  windowLabel: string;
}

/** Rows that are not part of the persistent prefix: conversation, headroom, and tools loaded on demand. */
const NOT_PREFIX = /^(messages|free space|autocompact buffer)$|\(deferred\)/i;

/**
 * The persistent prefix of a `/context` report. Categories with unreadable token counts are dropped
 * instead of counted as 0, so one odd row cannot skew the total.
 */
export function buildBudget(usage: ContextUsage): TokenBudget {
  const categories = usage.categories
    .filter((c) => !NOT_PREFIX.test(c.name.trim()) && Number.isFinite(c.tokens))
    .map(({ name, tokens, tokensLabel, percent }) => ({ name, tokens, tokensLabel, percent }));
  return {
    prefixTokens: categories.reduce((sum, c) => sum + c.tokens, 0),
    categories,
    usedLabel: usage.tokensUsedLabel,
    windowLabel: usage.tokensTotalLabel,
  };
}

/** Claude Code's floor for `autoCompactWindow` (settings reference). */
export const MIN_AUTO_COMPACT_WINDOW = 100_000;

export type AutoCompactParse = { ok: true; value: number | null } | { ok: false };

/** Reads the text box: blank clears the key (null); anything but a whole number >= 100000 is rejected. */
export function parseAutoCompactWindow(text: string): AutoCompactParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false };
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= MIN_AUTO_COMPACT_WINDOW ? { ok: true, value } : { ok: false };
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The `env` object to save after setting or removing one key. Starts from the open scope's own `env`
 * (a missing or malformed one counts as empty), so the scope's other keys survive, and the other
 * scope's keys are never copied in. Null when nothing is left, which removes `env` from the file.
 */
export function withEnvKey(env: unknown, key: string, value: string | null): Record<string, unknown> | null {
  const next = { ...(isRecord(env) ? env : {}) };
  if (value === null || value === '') delete next[key];
  else next[key] = value;
  return Object.keys(next).length > 0 ? next : null;
}

/** The `modelSettings` object after setting (or, with null, clearing) one model's `effortLevel`; other fields and models are kept. */
export function withModelEffort(
  modelSettings: unknown,
  model: string,
  level: string | null,
): Record<string, unknown> | null {
  const all: Record<string, unknown> = { ...(isRecord(modelSettings) ? modelSettings : {}) };
  // The file may spell the model with a date or `[1m]`; edit that entry rather than adding a twin.
  const key = Object.keys(all).find((k) => canonicalModelName(k) === model) ?? model;
  const entry = { ...(isRecord(all[key]) ? (all[key] as Record<string, unknown>) : {}) };
  if (level === null) delete entry.effortLevel;
  else entry.effortLevel = level;
  if (Object.keys(entry).length > 0) all[key] = entry;
  else delete all[key];
  return Object.keys(all).length > 0 ? all : null;
}

/** The levels the official docs list for `modelSettings.<model>.effortLevel`. */
const DOCUMENTED_LEVELS = ['low', 'medium', 'high', 'xhigh'];

export interface EffortModel {
  /** Canonical name, as `modelSettings` is keyed. */
  model: string;
  levels: string[];
}

/** Models the CLI says take an effort level, each with the documented levels it supports. */
export function effortModels(controlResponse: CliConfigControlResponse | null): EffortModel[] {
  const seen = new Map<string, EffortModel>();
  for (const info of controlResponse?.response?.response?.models ?? []) {
    const model = canonicalModelName(info.resolvedModel);
    if (!model || seen.has(model) || !info.supportsEffort) continue;
    const levels = (info.supportedEffortLevels ?? []).filter((l) => DOCUMENTED_LEVELS.includes(l));
    if (levels.length > 0) seen.set(model, { model, levels });
  }
  return [...seen.values()];
}
