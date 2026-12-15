import { describe, it, expect } from 'vitest';
import type { CliConfigControlResponse } from '@/types/slashCommand';
import { isMissingStyle, readOutputStyles, savedOutputStyle } from '../outputStylesModel';

const withInit = (init: Record<string, unknown>) =>
  ({ type: 'control_response', response: { subtype: 'success', request_id: 'r', response: init } }) as unknown as CliConfigControlResponse;

describe('readOutputStyles', () => {
  it('DW_4.1 returns every style in the CLI order and the active one', () => {
    const info = readOutputStyles(withInit({ output_style: 'Learning', available_output_styles: ['default', 'Explanatory', 'Learning'] }));
    expect(info).toEqual({ available: ['default', 'Explanatory', 'Learning'], active: 'Learning' });
  });

  it('is null without init data, so a loading tab is not mistaken for an empty list', () => {
    expect(readOutputStyles(null)).toBeNull();
    expect(readOutputStyles({ type: 'control_response', response: {} } as unknown as CliConfigControlResponse)).toBeNull();
  });

  it('drops non-string entries and a malformed list instead of trusting the CLI', () => {
    expect(readOutputStyles(withInit({ output_style: 'a', available_output_styles: ['a', 3, null, 'b'] }))?.available).toEqual(['a', 'b']);
    expect(readOutputStyles(withInit({ output_style: 5, available_output_styles: 'nope' }))).toEqual({ available: [], active: null });
  });
});

describe('savedOutputStyle / isMissingStyle', () => {
  it('reads only a non-empty string', () => {
    expect(savedOutputStyle('Learning')).toBe('Learning');
    for (const v of [undefined, null, '', 4, {}]) expect(savedOutputStyle(v)).toBeNull();
  });

  it('flags a saved style the CLI does not list', () => {
    expect(isMissingStyle('gone', ['default'])).toBe(true);
    expect(isMissingStyle('default', ['default'])).toBe(false);
    expect(isMissingStyle(null, ['default'])).toBe(false);
  });
});
