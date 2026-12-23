import { useState } from 'react';
import { Button } from '@open-design/components';
import {
  RESTYLE_RESULT_FILE,
  restyleDraftsIn,
  restylePickOps,
  type RestyleVariant,
} from '@open-design/contracts';

import { useT } from '../i18n';
import type { Dict } from '../i18n/types';
import { deleteProjectFile, renameProjectFile } from '../providers/registry';
import type { WorkspaceCollabContext } from '../types';
import styles from './RestyleDraftBar.module.css';

const LABELS: Record<RestyleVariant, keyof Dict> = {
  close: 'restyle.close',
  modern: 'restyle.modern',
  bold: 'restyle.bold',
};

interface Props {
  projectId: string;
  fileNames: readonly string[];
  activeFile: string;
  /** The agent is still writing; picking now would race its next draft. */
  busy: boolean;
  readOnly: boolean;
  workspaceContext?: WorkspaceCollabContext | null;
  onOpen: (path: string) => void;
  /** The pick is on disk: `removed` drafts are gone, `kept` is the result file. */
  onPicked: (kept: string, removed: string[]) => Promise<void> | void;
}

/** Switcher for the drafts the `restyle` skill wrote; the CLI twin is `od restyle pick`. */
export function RestyleDraftBar({
  projectId,
  fileNames,
  activeFile,
  busy,
  readOnly,
  workspaceContext,
  onOpen,
  onPicked,
}: Props) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drafts = restyleDraftsIn(fileNames);
  if (drafts.length === 0) return null;
  const shown = drafts.find((draft) => draft.path === activeFile);

  async function pick(variant: RestyleVariant) {
    setPicking(true);
    setError(null);
    try {
      // The rename comes before any other draft is deleted, so a failure
      // there leaves all drafts in place.
      for (const op of restylePickOps(fileNames, variant)) {
        if (op.op === 'rename') await renameProjectFile(projectId, op.from, op.to, workspaceContext);
        else if (!(await deleteProjectFile(projectId, op.path, workspaceContext))) throw new Error(op.path);
      }
      await onPicked(RESTYLE_RESULT_FILE, drafts.map((draft) => draft.path));
    } catch (err) {
      setError(t('restyle.pickFailed', { detail: err instanceof Error ? err.message : String(err) }));
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className={styles.bar} data-testid="restyle-draft-bar">
      <div className={styles.drafts} role="group" aria-label={t('restyle.drafts')}>
        {drafts.map((draft) => (
          <button
            key={draft.variant}
            type="button"
            className={styles.draft}
            aria-pressed={draft === shown}
            onClick={() => onOpen(draft.path)}
          >
            {t(LABELS[draft.variant])}
          </button>
        ))}
      </div>
      {error ? (
        <span className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
      {shown && !readOnly ? (
        <Button size="sm" variant="primary" disabled={busy || picking} onClick={() => void pick(shown.variant)}>
          {t('restyle.useThis')}
        </Button>
      ) : null}
    </div>
  );
}
