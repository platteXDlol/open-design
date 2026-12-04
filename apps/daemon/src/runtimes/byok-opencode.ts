import type { ByokChatProviderConfig } from '@open-design/contracts';

export const BYOK_OPENCODE_AGENT_ID = 'byok-opencode';
export const BYOK_OPENCODE_PROVIDER_ID = 'open-design-byok';
export const BYOK_OPENCODE_API_KEY_ENV = 'OPEN_DESIGN_BYOK_API_KEY';
export const BYOK_OPENCODE_PROVIDER_REQUIRED_MESSAGE =
  'BYOK OpenCode requires a complete provider configuration for this run.';
const DEFAULT_CONTEXT_TOKEN_LIMIT = 128_000;
// Models often write a whole HTML page in one tool call; 16k truncated those
// into an empty response.
const DEFAULT_OUTPUT_TOKEN_LIMIT = 32_768;
// Headroom OpenCode keeps free before auto-compacting; a few photo Reads can
// add 10k+ tokens in one step, so the default output-sized buffer overflows.
const COMPACTION_RESERVED_TOKENS = 32_000;

const DEFAULT_BASE_URL_BY_PROTOCOL: Record<ByokChatProviderConfig['protocol'], string> = {
  anthropic: 'https://api.anthropic.com/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'https://ollama.com',
};

type ProviderPackage =
  | '@ai-sdk/anthropic'
  | '@ai-sdk/openai'
  | '@ai-sdk/openai-compatible'
  | '@ai-sdk/azure'
  | '@ai-sdk/google';

export interface OpenCodeByokProviderConfig {
  providerId: string;
  modelId: string;
  env: Record<string, string>;
  config: Record<string, unknown>;
}

export function opencodeByokModelId(model: string | null | undefined): string | null {
  const trimmed = typeof model === 'string' ? model.trim() : '';
  if (!trimmed || trimmed.toLowerCase() === 'default') return null;
  if (trimmed.startsWith(`${BYOK_OPENCODE_PROVIDER_ID}/`)) return trimmed;
  return `${BYOK_OPENCODE_PROVIDER_ID}/${trimmed}`;
}

export function buildOpenCodeByokProviderConfig(
  provider: ByokChatProviderConfig | null | undefined,
  model: string | null | undefined,
): OpenCodeByokProviderConfig | null {
  if (!provider || typeof provider !== 'object') return null;
  const protocol = provider.protocol;
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_BASE_URL_BY_PROTOCOL, protocol)) {
    return null;
  }
  const apiKey = typeof provider.apiKey === 'string' ? provider.apiKey.trim() : '';
  const rawModel = typeof model === 'string' ? model.trim() : '';
  const defaultBaseUrl = DEFAULT_BASE_URL_BY_PROTOCOL[protocol];
  const baseUrl = normalizeProviderBaseUrl(
    protocol,
    typeof provider.baseUrl === 'string' && provider.baseUrl.trim()
      ? provider.baseUrl.trim()
      : defaultBaseUrl,
  );
  const needsApiKey = requiresApiKey(provider, baseUrl);
  if (needsApiKey && !apiKey) return null;
  if (!rawModel || rawModel.toLowerCase() === 'default') return null;
  if (!baseUrl) return null;

  const modelId = opencodeByokModelId(rawModel);
  if (!modelId) return null;

  const providerEntry = buildProviderEntry(
    protocol,
    baseUrl,
    provider.apiVersion,
    needsApiKey,
  );
  const config = {
    compaction: { reserved: COMPACTION_RESERVED_TOKENS },
    provider: {
      [BYOK_OPENCODE_PROVIDER_ID]: {
        name: 'OpenDesign BYOK',
        ...providerEntry,
        models: {
          [rawModel]: {
            name: rawModel,
            // BYOK capability is unknown, not text-only. Allow OpenCode to
            // forward images (including later Read tool results) and let the
            // configured endpoint validate them. This run-scoped transport
            // policy is not a persisted claim about the model's capabilities.
            attachment: true,
            modalities: { input: ['text', 'image'], output: ['text'] },
            limit: {
              context: DEFAULT_CONTEXT_TOKEN_LIMIT,
              output: DEFAULT_OUTPUT_TOKEN_LIMIT,
            },
          },
        },
      },
    },
  };

  return {
    providerId: BYOK_OPENCODE_PROVIDER_ID,
    modelId,
    env: needsApiKey ? { [BYOK_OPENCODE_API_KEY_ENV]: apiKey } : {},
    config,
  };
}

function normalizeProviderBaseUrl(
  protocol: ByokChatProviderConfig['protocol'],
  baseUrl: string,
): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return trimmed;
  // Same /vN rule as the connection test and direct BYOK chat, so a green
  // connection test predicts the URL the OpenCode run will actually call.
  if (protocol !== 'ollama' && !hasVersionedApiPath(trimmed)) {
    return appendVersionedApiPath(trimmed);
  }
  if (protocol === 'ollama') {
    if (isExactOrigin(trimmed, 'https://ollama.com')) return 'https://ollama.com/v1';
    if (isLocalOllamaOriginPath(trimmed)) return `${trimmed}/v1`;
    if (trimmed.endsWith('/api')) return `${trimmed.slice(0, -4)}/v1`;
  }
  return trimmed;
}

function requiresApiKey(
  provider: ByokChatProviderConfig,
  baseUrl: string,
): boolean {
  const protocol = provider.protocol;
  if (provider.requiresApiKey === false) return false;
  return protocol !== 'ollama' || !isLocalOllamaBaseUrl(baseUrl);
}

function isLocalOllamaBaseUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

function isLocalOllamaOriginPath(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      isLocalOllamaBaseUrl(value) &&
      (parsed.pathname === '' || parsed.pathname === '/')
    );
  } catch {
    return false;
  }
}

function isExactOrigin(value: string, origin: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.origin === origin && (parsed.pathname === '' || parsed.pathname === '/');
  } catch {
    return value === origin;
  }
}

function isRealOpenAIHost(baseUrl: string): boolean {
  if (!baseUrl) return true;
  try {
    return new URL(baseUrl).hostname === 'api.openai.com';
  } catch {
    return true;
  }
}

function buildProviderEntry(
  protocol: ByokChatProviderConfig['protocol'],
  baseUrl: string,
  apiVersion: string | undefined,
  includeApiKey: boolean,
): { npm: ProviderPackage; options: Record<string, unknown> } {
  const apiKeyOption = includeApiKey
    ? { apiKey: `{env:${BYOK_OPENCODE_API_KEY_ENV}}` }
    : {};
  switch (protocol) {
    case 'anthropic':
      return {
        npm: '@ai-sdk/anthropic',
        options: {
          ...apiKeyOption,
          ...(baseUrl ? { baseURL: baseUrl } : {}),
        },
      };
    case 'ollama':
      return {
        npm: '@ai-sdk/openai-compatible',
        options: {
          baseURL: baseUrl,
          ...apiKeyOption,
        },
      };
    case 'openai':
      // Real OpenAI speaks the Responses API via @ai-sdk/openai. Every other
      // host under the "openai" protocol (DeepSeek, vLLM, etc.) only serves
      // /chat/completions, so route it through @ai-sdk/openai-compatible.
      if (isRealOpenAIHost(baseUrl)) {
        return {
          npm: '@ai-sdk/openai',
          options: {
            ...apiKeyOption,
            ...(baseUrl ? { baseURL: baseUrl } : {}),
          },
        };
      }
      return {
        npm: '@ai-sdk/openai-compatible',
        options: {
          baseURL: baseUrl,
          ...apiKeyOption,
        },
      };
  }
}

function safeUrlPathname(value: string): string {
  try {
    return new URL(value).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function hasVersionedApiPath(value: string): boolean {
  return /\/v\d+(?:\/|$)/.test(safeUrlPathname(value));
}

function appendVersionedApiPath(value: string): string {
  try {
    const url = new URL(value);
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/v1`;
    return url.toString();
  } catch {
    return `${value}/v1`;
  }
}
