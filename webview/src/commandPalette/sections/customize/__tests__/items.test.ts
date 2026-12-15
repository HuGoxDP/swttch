import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Route } from '@/router';

const openSettingsAt = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@/utils/openSettingsAt', () => ({ openSettingsAt }));

import { getCustomizeItems } from '../items';

const byId = (id: string) => getCustomizeItems().find((i) => i.id === id)!;

beforeEach(() => openSettingsAt.mockClear());

describe('customize palette items', () => {
  it.each([
    ['agents', Route.SETTINGS_AGENTS],
    ['memory', Route.SETTINGS_MEMORY],
    ['hooks', Route.SETTINGS_HOOKS],
    ['manage-plugins', Route.SETTINGS_PLUGINS],
    ['output-styles', Route.SETTINGS_OUTPUT_STYLES],
    ['token-budget', Route.SETTINGS_TOKEN_BUDGET],
  ])('DW_2_4 %s is enabled and opens its settings tab', async (id, route) => {
    expect(byId(id).disabled).toBe(false);
    await byId(id).execute();
    expect(openSettingsAt).toHaveBeenCalledWith(route);
  });

  it.each(['permissions'])('DW_2_4 %s stays disabled', async (id) => {
    expect(byId(id).disabled).toBe(true);
    await byId(id).execute();
    expect(openSettingsAt).not.toHaveBeenCalled();
  });
});
