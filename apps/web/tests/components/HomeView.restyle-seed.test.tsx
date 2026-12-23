// @vitest-environment jsdom

import { pickHomeTemplate as pickTypePill } from '../helpers/home-template-picker';
//
// The Website-clone chip is the one create chip that writes into the composer:
// an empty composer gets a localized "clone this site:" scaffold, because the
// scenario is meaningless without a target URL. Every other create chip is a
// pure mode switch that preserves whatever draft is already there.
//
// Those two rules collide unless the scaffold is distinguishable from a draft:
// left in place, host-authored text follows the user into Slide deck, Image,
// Document and every other tab it means nothing in.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { HomeView } from '../../src/components/HomeView';
import { I18nProvider } from '../../src/i18n';
import type { Dict } from '../../src/i18n/types';
import { ar } from '../../src/i18n/locales/ar';
import { de } from '../../src/i18n/locales/de';
import { en } from '../../src/i18n/locales/en';
import { esES } from '../../src/i18n/locales/es-ES';
import { fa } from '../../src/i18n/locales/fa';
import { fr } from '../../src/i18n/locales/fr';
import { hu } from '../../src/i18n/locales/hu';
import { id } from '../../src/i18n/locales/id';
// Aliased: the bare `it` export would shadow vitest's own `it`.
import { it as itIT } from '../../src/i18n/locales/it';
import { ja } from '../../src/i18n/locales/ja';
import { ko } from '../../src/i18n/locales/ko';
import { pl } from '../../src/i18n/locales/pl';
import { ptBR } from '../../src/i18n/locales/pt-BR';
import { ru } from '../../src/i18n/locales/ru';
import { th } from '../../src/i18n/locales/th';
import { tr } from '../../src/i18n/locales/tr';
import { uk } from '../../src/i18n/locales/uk';
import { zhCN } from '../../src/i18n/locales/zh-CN';
import { zhTW } from '../../src/i18n/locales/zh-TW';
import { writeHomeGuideStage } from '../../src/components/home-hero/firstRunGuide';
import { setHomeHeroPrompt } from '../helpers/home-hero-lexical';

const analyticsMocks = vi.hoisted(() => ({ track: vi.fn() }));

vi.mock('../../src/analytics/provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/analytics/provider')>();
  return {
    ...actual,
    useAnalytics: () => ({
      track: analyticsMocks.track,
      newRequestId: () => 'request-1',
      setConfigureGlobals: vi.fn(),
      setConsent: vi.fn(),
      setIdentity: vi.fn(),
    }),
  };
});

const SEED = en['homeHero.chip.restylePromptSeed'];

// Named individually rather than read off the app's internal dict registry, so
// a locale dropped from that registry still fails here instead of silently
// falling out of the contract.
const NON_ENGLISH_LOCALES: ReadonlyArray<readonly [string, Dict]> = [
  ['ar', ar], ['de', de], ['es-ES', esES], ['fa', fa], ['fr', fr],
  ['hu', hu], ['id', id], ['it', itIT], ['ja', ja], ['ko', ko],
  ['pl', pl], ['pt-BR', ptBR], ['ru', ru], ['th', th], ['tr', tr],
  ['uk', uk], ['zh-CN', zhCN], ['zh-TW', zhTW],
];

function scenarioPlugin(id: string, title: string) {
  return {
    id,
    title,
    version: '0.1.0',
    trust: 'bundled' as const,
    sourceKind: 'bundled' as const,
    source: `/tmp/${id}`,
    capabilitiesGranted: ['prompt:inject'],
    fsPath: `/tmp/${id}`,
    installedAt: 0,
    updatedAt: 0,
    manifest: {
      name: id,
      title,
      version: '0.1.0',
      description: title,
      od: { kind: 'scenario', taskKind: 'new-generation', useCase: { query: `${title} brief.` } },
    },
  };
}

function stubPlugins() {
  const plugins = [
    scenarioPlugin('example-web-clone', 'Website clone'),
    scenarioPlugin('example-simple-deck', 'Slide deck'),
    scenarioPlugin('example-web-prototype', 'Prototype'),
  ];
  vi.stubGlobal('fetch', vi.fn(async (url: RequestInfo | URL) => {
    const href = typeof url === 'string' ? url : url.toString();
    if (href === '/api/plugins') {
      return new Response(JSON.stringify({ plugins }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }));
}

function renderHome() {
  return render(
    <I18nProvider initial="en">
      <HomeView
        projects={[]}
        onSubmit={() => undefined}
        onOpenProject={() => undefined}
      />
    </I18nProvider>,
  );
}



function composerText(): string {
  return (screen.getByTestId('home-hero-input').textContent ?? '');
}

afterEach(() => {
  vi.unstubAllGlobals();
  analyticsMocks.track.mockClear();
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('Restyle entry on Home', () => {
  it('seeds the composer, and hands it over cleanly to and from Website clone', async () => {
    writeHomeGuideStage('done');
    stubPlugins();
    renderHome();

    await pickTypePill('restyle');
    await waitFor(() => expect(composerText()).toContain(SEED));

    await pickTypePill('web-clone');
    await waitFor(() => expect(composerText()).toContain(en['homeHero.chip.webClonePromptSeed']));
    expect(composerText()).not.toContain(SEED);

    await pickTypePill('restyle');
    await waitFor(() => expect(composerText()).toContain(SEED));
    await pickTypePill('deck');
    await waitFor(() => expect(composerText().trim()).toBe(''));
  });

  it('keeps a draft the user already wrote', async () => {
    writeHomeGuideStage('done');
    stubPlugins();
    renderHome();

    setHomeHeroPrompt('my own words');
    await waitFor(() => expect(composerText()).toContain('my own words'));
    await pickTypePill('restyle');
    await waitFor(() => expect(composerText()).toContain('my own words'));
    expect(composerText()).not.toContain(SEED);
  });

  // The daemon loads the skill when the message says "restyle"
  // (apps/daemon/src/restyle-intent.ts), so a fully translated seed would
  // silently start an ordinary prototype run.
  it('says "restyle" in every locale', () => {
    const silent = [['en', en] as const, ...NON_ENGLISH_LOCALES]
      .filter(([, dict]) => !/\brestyle\b.*[:\uff1a]\s*$/i.test(dict['homeHero.chip.restylePromptSeed']))
      .map(([name]) => name);
    expect(silent).toEqual([]);
  });
});
