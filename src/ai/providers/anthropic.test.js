import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildRequestBody } from './anthropic.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('buildRequestBody', () => {
  it('uses claude-sonnet-4-6 when no model is configured', () => {
    expect(buildRequestBody([], [], {}).model).toBe('claude-sonnet-4-6');
  });

  it('uses claude-sonnet-4-6 with the gpt-5.4 editor default', async () => {
    vi.stubEnv('VITE_AI_MODEL', undefined);
    vi.resetModules();
    const { DEFAULT_AI_CONFIG } = await import('../../config/defaults.js');

    expect(buildRequestBody([], [], DEFAULT_AI_CONFIG).model).toBe('claude-sonnet-4-6');
  });

  it('keeps a configured Claude model', () => {
    const model = 'claude-opus-4-6';
    expect(buildRequestBody([], [], { model }).model).toBe(model);
  });
});
