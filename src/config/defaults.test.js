import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('DEFAULT_AI_CONFIG', () => {
  it('defaults to gpt-5.4 when VITE_AI_MODEL is unset', async () => {
    vi.stubEnv('VITE_AI_MODEL', undefined);
    vi.resetModules();
    const { DEFAULT_AI_CONFIG } = await import('./defaults.js');

    expect(DEFAULT_AI_CONFIG.model).toBe('gpt-5.4');
  });

  it('uses the model set in VITE_AI_MODEL', async () => {
    vi.stubEnv('VITE_AI_MODEL', 'claude-opus-4-6');
    vi.resetModules();
    const { DEFAULT_AI_CONFIG } = await import('./defaults.js');

    expect(DEFAULT_AI_CONFIG.model).toBe('claude-opus-4-6');
  });
});
