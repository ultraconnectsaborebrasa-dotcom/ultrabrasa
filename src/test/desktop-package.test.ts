import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { stageDesktop, nativeFiles } = require('../../electron/stage-package.cjs');

describe('connected desktop package allowlist', () => {
  it('copies only native shell files and preserves package identity', () => {
    const temp = mkdtempSync(join(tmpdir(), 'ultrabrasa-stage-'));
    try {
      const root = join(temp, 'repo'), target = join(temp, 'staged');
      mkdirSync(join(root, 'electron'), { recursive: true });
      mkdirSync(join(root, '.output', 'server'), { recursive: true });
      writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'tanstack_start_ts', main: 'electron/main.cjs', dependencies: { private: '1' } }));
      writeFileSync(join(root, '.env'), 'test-only');
      writeFileSync(join(root, '.output', 'server', 'index.mjs'), 'test-only');
      for (const file of nativeFiles) writeFileSync(join(root, 'electron', file), file);
      stageDesktop(root, target);
      expect(readdirSync(target).sort()).toEqual(['electron', 'package.json']);
      expect(readdirSync(join(target, 'electron')).sort()).toEqual([...nativeFiles].sort());
      expect(JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))).toEqual({ name: 'tanstack_start_ts', version: '0.0.0', main: 'electron/main.cjs' });
      expect(() => stageDesktop(root, target)).toThrow();
    } finally { rmSync(temp, { recursive: true, force: true }); }
  });
});
