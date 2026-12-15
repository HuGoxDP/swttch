import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (root: string, file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', root, 'src', 'shared', file), 'utf8').replace(/\r\n/g, '\n');

describe('shared types are mirrored 1:1 in webview/src/shared', () => {
  it.each(['hooks.ts', 'plugins.ts', 'message-type.ts'])('DW_1_3 %s is identical in both folders', (file) => {
    expect(read('webview', file)).toBe(read('backend', file));
  });
});
