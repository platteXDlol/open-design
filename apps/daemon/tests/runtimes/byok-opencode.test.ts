import { describe, expect, it } from 'vitest';

import { agentCapabilities } from '../../src/runtimes/capabilities.js';
import {
  BYOK_OPENCODE_API_KEY_ENV,
  BYOK_OPENCODE_PROVIDER_ID,
  buildOpenCodeByokProviderConfig,
  opencodeByokModelId,
} from '../../src/runtimes/byok-opencode.js';
import { byokOpenCodeAgentDef } from '../../src/runtimes/defs/byok-opencode.js';

describe('byok-opencode runtime config', () => {
  it('gates non-interactive permission bypass on the installed OpenCode capability', () => {
    agentCapabilities.delete('byok-opencode');
    expect(byokOpenCodeAgentDef.helpArgs).toEqual(['run', '--help']);
    expect(byokOpenCodeAgentDef.capabilityFlags).toEqual({
      '--dangerously-skip-permissions': 'skipPermissions',
    });
    expect(byokOpenCodeAgentDef.buildArgs('', [], [], {})).toEqual([
      'run',
      '--format',
      'json',
    ]);

    agentCapabilities.set('byok-opencode', { skipPermissions: true });
    try {
      expect(byokOpenCodeAgentDef.buildArgs('', [], [], { model: 'gpt-5.5' })).toEqual([
        'run',
        '--format',
        'json',
        '--dangerously-skip-permissions',
        '-m',
        'open-design-byok/gpt-5.5',
      ]);
    } finally {
      agentCapabilities.delete('byok-opencode');
    }
  });

  it.each(['openai', 'anthropic', 'ollama'] as const)(
    'allows images from attachments and Read tools for unknown %s models',
    (protocol) => {
      const out = buildOpenCodeByokProviderConfig(
        { protocol, apiKey: 'test-key', baseUrl: 'https://provider.example/v1' },
        'new-custom-model',
      );

      expect(out?.config).toMatchObject({
        provider: {
          [BYOK_OPENCODE_PROVIDER_ID]: {
            models: {
              'new-custom-model': {
                modalities: { input: ['text', 'image'], output: ['text'] },
              },
            },
          },
        },
      });
    },
  );

  it('sets a context limit and a compaction reserve so image-heavy runs compact before overflowing and one-shot page writes fit', () => {
    const out = buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'local-key', baseUrl: 'http://192.168.1.18:8080' },
      'local-model',
    );
    expect(out?.config).toMatchObject({
      compaction: { reserved: 32_000 },
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          models: {
            'local-model': {
              attachment: true,
              limit: { context: 128_000, output: 32_768 },
            },
          },
        },
      },
    });
  });

  it('prefixes raw BYOK models with the run-scoped OpenCode provider id', () => {
    expect(opencodeByokModelId('gpt-4o-mini')).toBe('open-design-byok/gpt-4o-mini');
    expect(opencodeByokModelId('open-design-byok/gpt-4o-mini')).toBe('open-design-byok/gpt-4o-mini');
    expect(opencodeByokModelId('default')).toBeNull();
  });

  it('builds OpenAI-compatible provider config without embedding the secret in JSON', () => {
    const out = buildOpenCodeByokProviderConfig(
      {
        protocol: 'openai',
        apiKey: 'sk-secret',
        baseUrl: 'https://api.senseaudio.cn',
      },
      'deepseek-v4-flash',
    );

    expect(out?.modelId).toBe('open-design-byok/deepseek-v4-flash');
    expect(out?.env).toEqual({ [BYOK_OPENCODE_API_KEY_ENV]: 'sk-secret' });
    expect(JSON.stringify(out?.config)).not.toContain('sk-secret');
    expect(out?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai-compatible',
          options: {
            baseURL: 'https://api.senseaudio.cn/v1',
            apiKey: `{env:${BYOK_OPENCODE_API_KEY_ENV}}`,
          },
          models: {
            'deepseek-v4-flash': {
              name: 'deepseek-v4-flash',
              limit: {
                context: 128_000,
                output: 32_768,
              },
            },
          },
        },
      },
    });
  });

  it('maps native OpenAI BYOK to the OpenAI provider package', () => {
    const out = buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'sk-openai', baseUrl: 'https://api.openai.com/v1' },
      'gpt-5.5',
    );

    expect(out?.modelId).toBe('open-design-byok/gpt-5.5');
    expect(out?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai',
          options: {
            baseURL: 'https://api.openai.com/v1',
            apiKey: `{env:${BYOK_OPENCODE_API_KEY_ENV}}`,
          },
          models: {
            'gpt-5.5': {
              name: 'gpt-5.5',
            },
          },
        },
      },
    });
  });

  it('routes OpenAI-protocol BYOK with a non-OpenAI base URL to the OpenAI-compatible provider package', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'sk-deepseek', baseUrl: 'https://api.deepseek.com' },
      'deepseek-v4-pro',
    )?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai-compatible',
          options: {
            baseURL: 'https://api.deepseek.com/v1',
            apiKey: `{env:${BYOK_OPENCODE_API_KEY_ENV}}`,
          },
        },
      },
    });
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'sk-openai', baseUrl: 'https://api.openai.com' },
      'deepseek-v4-pro',
    )?.config).toMatchObject({
      provider: { [BYOK_OPENCODE_PROVIDER_ID]: { npm: '@ai-sdk/openai' } },
    });
  });

  // Connection test and direct BYOK chat both call `${base}/v1/chat/completions`
  // when the base has no /vN segment; the OpenCode run must hit the same URL
  // or a green connection test is followed by a 404 run (llama-swap, vLLM...).
  it.each([
    ['http://192.168.1.18:8080', 'http://192.168.1.18:8080/v1'],
    ['http://192.168.1.18:8080/', 'http://192.168.1.18:8080/v1'],
    ['https://gateway.example.com/openai', 'https://gateway.example.com/openai/v1'],
    ['https://openrouter.ai/api/v1', 'https://openrouter.ai/api/v1'],
    ['https://api.deepinfra.com/v1/openai', 'https://api.deepinfra.com/v1/openai'],
  ])('adds /v1 to unversioned OpenAI-compatible base URL %s', (baseUrl, expected) => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'k', baseUrl },
      'hlc-coding-5.5',
    )?.config).toMatchObject({
      provider: { [BYOK_OPENCODE_PROVIDER_ID]: { options: { baseURL: expected } } },
    });
  });

  it('normalizes origin-only native provider base URLs for OpenCode provider packages', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'anthropic', apiKey: 'sk-ant', baseUrl: 'https://api.anthropic.com' },
      'claude-sonnet-4-5',
    )?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/anthropic',
          options: { baseURL: 'https://api.anthropic.com/v1' },
        },
      },
    });
  });

  it.each([
    {
      name: 'MiniMax',
      baseUrl: 'https://api.minimax.io/anthropic',
      expectedBaseUrl: 'https://api.minimax.io/anthropic/v1',
    },
    {
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/anthropic',
      expectedBaseUrl: 'https://api.deepseek.com/anthropic/v1',
    },
    {
      name: 'MiMo',
      baseUrl: 'https://token-plan-cn.xiaomimimo.com/anthropic',
      expectedBaseUrl: 'https://token-plan-cn.xiaomimimo.com/anthropic/v1',
    },
  ])(
    'adds the Anthropic API version to the $name compatibility base URL',
    ({ baseUrl, expectedBaseUrl }) => {
      expect(buildOpenCodeByokProviderConfig(
        {
          protocol: 'anthropic',
          apiKey: 'anthropic-compatible-key',
          baseUrl,
        },
        'anthropic-compatible-model',
      )?.config).toMatchObject({
        provider: {
          [BYOK_OPENCODE_PROVIDER_ID]: {
            npm: '@ai-sdk/anthropic',
            options: {
              baseURL: expectedBaseUrl,
            },
          },
        },
      });
    },
  );

  it('preserves an Anthropic compatibility base URL that already has a version segment', () => {
    expect(buildOpenCodeByokProviderConfig(
      {
        protocol: 'anthropic',
        apiKey: 'anthropic-compatible-key',
        baseUrl: 'https://gateway.example.com/anthropic/v2/proxy',
      },
      'anthropic-compatible-model',
    )?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/anthropic',
          options: {
            baseURL: 'https://gateway.example.com/anthropic/v2/proxy',
          },
        },
      },
    });
  });

  it.each([
    {
      name: 'query parameters',
      baseUrl: 'https://gateway.example.com/anthropic?tenant=x',
      expectedBaseUrl: 'https://gateway.example.com/anthropic/v1?tenant=x',
    },
    {
      name: 'a fragment',
      baseUrl: 'https://gateway.example.com/anthropic#route',
      expectedBaseUrl: 'https://gateway.example.com/anthropic/v1#route',
    },
  ])(
    'preserves $name when versioning an Anthropic compatibility base URL',
    ({ baseUrl, expectedBaseUrl }) => {
      expect(buildOpenCodeByokProviderConfig(
        {
          protocol: 'anthropic',
          apiKey: 'anthropic-compatible-key',
          baseUrl,
        },
        'anthropic-compatible-model',
      )?.config).toMatchObject({
        provider: {
          [BYOK_OPENCODE_PROVIDER_ID]: {
            options: {
              baseURL: expectedBaseUrl,
            },
          },
        },
      });
    },
  );

  it('maps other native BYOK protocols to provider packages', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'anthropic', apiKey: 'sk-ant', baseUrl: 'https://api.anthropic.com' },
      'claude-sonnet-4-5',
    )?.config).toMatchObject({
      provider: { [BYOK_OPENCODE_PROVIDER_ID]: { npm: '@ai-sdk/anthropic' } },
    });
  });

  it('defaults OpenAI providers without a base URL to api.openai.com', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'openai', apiKey: 'openai-key', baseUrl: '' },
      'gpt-4o',
    )?.config).toMatchObject({
      provider: { [BYOK_OPENCODE_PROVIDER_ID]: { options: { baseURL: 'https://api.openai.com/v1' } } },
    });
  });

  it('maps Ollama Cloud to OpenCode documented OpenAI-compatible v1 config', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'ollama', apiKey: 'ollama-key', baseUrl: 'https://ollama.com' },
      'gpt-oss:20b',
    )?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai-compatible',
          options: {
            baseURL: 'https://ollama.com/v1',
            apiKey: `{env:${BYOK_OPENCODE_API_KEY_ENV}}`,
          },
          models: {
            'gpt-oss:20b': {
              name: 'gpt-oss:20b',
            },
          },
        },
      },
    });
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'ollama', apiKey: 'ollama-key', baseUrl: 'https://ollama.example.com/api' },
      'llama3.1',
    )?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          options: {
            baseURL: 'https://ollama.example.com/v1',
          },
        },
      },
    });
  });

  it('allows keyless local Ollama and normalizes it to the OpenAI-compatible v1 endpoint', () => {
    const out = buildOpenCodeByokProviderConfig(
      { protocol: 'ollama', apiKey: '', baseUrl: 'http://localhost:11434' },
      'llama3.2',
    );

    expect(out?.modelId).toBe('open-design-byok/llama3.2');
    expect(out?.env).toEqual({});
    expect(out?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai-compatible',
          options: {
            baseURL: 'http://localhost:11434/v1',
          },
        },
      },
    });
    const provider = (out?.config.provider as Record<string, { options?: Record<string, unknown> }> | undefined)
      ?.[BYOK_OPENCODE_PROVIDER_ID];
    expect(provider?.options).not.toHaveProperty('apiKey');
  });

  it('still requires an API key for non-local Ollama providers', () => {
    expect(buildOpenCodeByokProviderConfig(
      { protocol: 'ollama', apiKey: '', baseUrl: 'https://ollama.com' },
      'gpt-oss:20b',
    )).toBeNull();
  });

  it('allows explicit keyless OpenAI-compatible presets such as vLLM', () => {
    const out = buildOpenCodeByokProviderConfig(
      {
        protocol: 'openai',
        apiKey: '',
        baseUrl: 'http://127.0.0.1:8000/v1',
        requiresApiKey: false,
      },
      'model',
    );

    expect(out?.modelId).toBe('open-design-byok/model');
    expect(out?.env).toEqual({});
    expect(out?.config).toMatchObject({
      provider: {
        [BYOK_OPENCODE_PROVIDER_ID]: {
          npm: '@ai-sdk/openai-compatible',
          options: {
            baseURL: 'http://127.0.0.1:8000/v1',
          },
        },
      },
    });
    const provider = (out?.config.provider as Record<string, { options?: Record<string, unknown> }> | undefined)
      ?.[BYOK_OPENCODE_PROVIDER_ID];
    expect(provider?.options).not.toHaveProperty('apiKey');
  });
});
