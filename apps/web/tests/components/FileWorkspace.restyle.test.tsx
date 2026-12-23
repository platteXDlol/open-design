// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FileWorkspace } from '../../src/components/FileWorkspace';
import { deleteProjectFile, renameProjectFile } from '../../src/providers/registry';
import type { ProjectFile } from '../../src/types';

vi.mock('../../src/providers/registry', async () => {
  const actual = await vi.importActual<typeof import('../../src/providers/registry')>(
    '../../src/providers/registry',
  );
  return {
    ...actual,
    fetchProjectFileText: vi.fn().mockResolvedValue('<!doctype html><p>draft</p>'),
    fetchProjectFolders: vi.fn().mockResolvedValue([]),
    deleteProjectFile: vi.fn().mockResolvedValue(true),
    renameProjectFile: vi.fn().mockResolvedValue({ file: {} }),
  };
});

const html = (name: string): ProjectFile =>
  ({ name, path: name, type: 'file', size: 64, mtime: 1, kind: 'html', mime: 'text/html' }) as ProjectFile;
const DRAFTS = ['restyle/close.html', 'restyle/modern.html', 'restyle/bold.html'].map(html);

function renderWorkspace(files: ProjectFile[], active: string, extra: { streaming?: boolean; viewerOnly?: boolean } = {}) {
  const onTabsStateChange = vi.fn();
  const onRefreshFiles = vi.fn().mockResolvedValue(undefined);
  render(
    <FileWorkspace
      projectId="project-1"
      projectKind="prototype"
      files={files}
      liveArtifacts={[]}
      onRefreshFiles={onRefreshFiles}
      isDeck={false}
      tabsState={{ tabs: [active], active }}
      onTabsStateChange={onTabsStateChange}
      {...extra}
    />,
  );
  return { onTabsStateChange, onRefreshFiles };
}

const tab = (name: string) => screen.getByRole('button', { name });
const useThis = () => screen.getByRole('button', { name: 'Use this one' }) as HTMLButtonElement;

describe('FileWorkspace restyle drafts', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the three drafts above the preview and switches in place', async () => {
    const { onTabsStateChange } = renderWorkspace([html('index.html'), ...DRAFTS], 'restyle/close.html');

    expect(tab('Close to original').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(tab('Bold'));
    // Replaces the draft tab, so clicking through does not pile up file tabs.
    await waitFor(() =>
      expect(onTabsStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ tabs: ['restyle/bold.html'], active: 'restyle/bold.html' }),
      ),
    );
  });

  it('keeps the shown draft as restyle.html, deletes the others and opens the result', async () => {
    const { onTabsStateChange, onRefreshFiles } = renderWorkspace(
      [html('index.html'), ...DRAFTS],
      'restyle/modern.html',
    );
    fireEvent.click(useThis());

    await waitFor(() =>
      expect(onTabsStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ tabs: ['restyle.html'], active: 'restyle.html' }),
      ),
    );
    expect(vi.mocked(renameProjectFile).mock.calls.map((c) => c.slice(1, 3))).toEqual([
      ['restyle/modern.html', 'restyle.html'],
    ]);
    expect(vi.mocked(deleteProjectFile).mock.calls.map((c) => c[1])).toEqual([
      'restyle/close.html',
      'restyle/bold.html',
    ]);
    expect(onRefreshFiles).toHaveBeenCalled();
  });

  it('keeps every other draft and shows an error when the pick fails', async () => {
    vi.mocked(renameProjectFile).mockRejectedValueOnce(new Error('disk full'));
    renderWorkspace(DRAFTS, 'restyle/modern.html');
    fireEvent.click(useThis());

    expect((await screen.findByRole('alert')).textContent).toContain('disk full');
    expect(deleteProjectFile).not.toHaveBeenCalled();
  });

  it('cannot pick while the agent is still writing', () => {
    renderWorkspace(DRAFTS, 'restyle/modern.html', { streaming: true });
    expect(useThis().disabled).toBe(true);
  });

  it('stays out of the way without drafts, and offers no pick to read-only viewers', () => {
    renderWorkspace([html('index.html')], 'index.html');
    expect(screen.queryByRole('button', { name: 'Modern' })).toBeNull();
    cleanup();
    renderWorkspace(DRAFTS, 'restyle/modern.html', { viewerOnly: true });
    expect(tab('Modern')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use this one' })).toBeNull();
  });
});
