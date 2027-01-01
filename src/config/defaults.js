/**
 * Default configuration for the Data Contract Editor
 *
 * Uses Vite build-time environment variables (VITE_*).
 * For local dev: create .env.local with your keys
 * For public deployments (editor.datacontract.com): never set VITE_AI_API_KEY. Its value ends up in
 * the JavaScript every visitor downloads. Without it, the AI assistant is disabled.
 * For Docker: these are overridden by config.json at runtime
 */

export const DEFAULT_AI_CONFIG = {
  enabled: !!import.meta.env.VITE_AI_API_KEY,
  provider: import.meta.env.VITE_AI_PROVIDER || 'openai',
  endpoint: import.meta.env.VITE_AI_ENDPOINT || '',
  apiKey: import.meta.env.VITE_AI_API_KEY || '',
  model: import.meta.env.VITE_AI_MODEL || 'gpt-5.4',
  authHeader: import.meta.env.VITE_AI_AUTH_HEADER || 'bearer',
  maxTokens: 16384,
  temperature: 0.7,
};

export const DEFAULT_TESTS_CONFIG = {
  enabled: true,
  dataContractCliApiServerUrl: import.meta.env.VITE_TESTS_SERVER_URL || null,
  apiKey: null,
};
