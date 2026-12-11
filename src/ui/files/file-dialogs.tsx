'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { categoryAccessLabel } from '@/domain/category-grants';
import type { CatalogFile } from '@/domain/file-catalog';
import { maximumFileNameLength } from '@/domain/file-names';
import { formatFileSize } from '@/domain/file-size';
import type { MoveTargets } from '@/server/files/manage';
import { Button } from '@/ui/components/button';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Select } from '@/ui/components/select';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type FileDialogProps = { file: CatalogFile | null; onClose: () => void; onChanged: () => void };
type BodyProps = FileDialogProps & { file: CatalogFile };

const manageUrl = (id: string) => `/files/${id}/manage`;

function Done({ message, onClose }: { message: string; onClose: () => void }) {
  const t = useTexts().files.dialogs;
  return (
    <>
      <Notice kind="success">{message}</Notice>
      <Actions><Button type="button" autoFocus onClick={onClose}>{t.close}</Button></Actions>
    </>
  );
}

export function RenameFileDialog(props: FileDialogProps) {
  const { file, onClose } = props;
  const t = useTexts().files.dialogs;
  return (
    <Dialog open={file !== null} title={t.renameTitle} onClose={onClose}>
      {file && <RenameBody {...props} file={file} />}
    </Dialog>
  );
}

function RenameBody({ file, onClose, onChanged }: BodyProps) {
  const t = useTexts().files.dialogs;
  const { state, run } = useAction<unknown>(manageUrl(file.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'rename');
    void run(form);
  }
  if (state.kind === 'done') return <Done message={t.renamed} onClose={onClose} />;
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-file-error' : undefined}>
      <FormField id="rename-file-name" name="name" label={t.newName} type="text" defaultValue={file.name}
        maxLength={maximumFileNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-file-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{t.cancel}</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>
          {state.kind === 'saving' ? t.saving : t.save}
        </Button>
      </Actions>
    </form>
  );
}

export function DeleteFileDialog(props: FileDialogProps) {
  const { file, onClose } = props;
  const t = useTexts().files.dialogs;
  return (
    <Dialog open={file !== null} size="sm" title={file ? t.deleteTitle(file.name) : ''} onClose={onClose}>
      {file && <DeleteBody {...props} file={file} />}
    </Dialog>
  );
}

function DeleteBody({ file, onClose, onChanged }: BodyProps) {
  const language = useLanguage();
  const t = useTexts().files.dialogs;
  const { state, run } = useAction<unknown>(manageUrl(file.id), onChanged);
  if (state.kind === 'done') return <Done message={t.deleted} onClose={onClose} />;
  return (
    <>
      <p>
        {t.deleteBody(file.name, formatFileSize(language, file.sizeBytes))}
      </p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{t.cancel}</Button>
        <Button type="button" variant="danger" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>
          {state.kind === 'saving' ? t.deleting : t.deleteConfirm}
        </Button>
      </Actions>
    </>
  );
}

export function MoveFileDialog(props: FileDialogProps) {
  const { file, onClose } = props;
  const t = useTexts().files.dialogs;
  return (
    <Dialog open={file !== null} title={t.moveTitle} onClose={onClose}>
      {file && <MoveBody {...props} file={file} />}
    </Dialog>
  );
}

type Targets = MoveTargets['targets'];

// Which categories there are and whose access would change; loaded when the dialog opens.
function useMoveTargets(fileId: string) {
  const texts = useTexts();
  const [result, setResult] = useState<{ targets: Targets } | { error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    fetch(manageUrl(fileId), { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json() as MoveTargets & { error?: string };
        return response.ok ? { targets: data.targets } : { error: data.error ?? texts.files.server.loadFailed };
      })
      .catch(() => ({ error: texts.common.unreachable }))
      .then((loaded) => { if (current) setResult(loaded); });
    return () => { current = false; };
  }, [fileId, attempt, texts]);
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((count) => count + 1);
  }, []);
  return { result, retry };
}

function MoveBody({ file, onClose, onChanged }: BodyProps) {
  const language = useLanguage();
  const t = useTexts().files.dialogs;
  const { result, retry } = useMoveTargets(file.id);
  const { state, run } = useAction<unknown>(manageUrl(file.id), onChanged);
  const [chosen, setChosen] = useState('');
  if (state.kind === 'done') return <Done message={t.moved} onClose={onClose} />;

  const targets = result && 'targets' in result ? result.targets : [];
  const target = targets.find(({ id }) => id === chosen);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    const form = intentForm('move');
    form.set('categoryId', target.id);
    void run(form);
  }
  return (
    <form onSubmit={submit}>
      <p>{t.moveBody(file.name)}</p>
      {result === null && <p role="status">{t.loadingCategories}</p>}
      {result && 'error' in result && (
        <>
          <Notice kind="error">{result.error}</Notice>
          <Button type="button" onClick={retry}>{t.retry}</Button>
        </>
      )}
      {result && 'targets' in result && (targets.length === 0
        ? <Notice kind="info">{t.noOtherCategory}</Notice>
        : (
          <>
            <Select id="move-file-target" label={t.targetCategory} value={chosen} onChange={setChosen}
              options={targets.map(({ id, name }) => ({ value: id, label: name }))} />
            <div className="files-move-changes" role="status">
              {target && (target.changes.length === 0
                ? <p>{t.rightsSame}</p>
                : (
                  <>
                    <p>{t.rightsChange}</p>
                    <ul>
                      {target.changes.map(({ groupId, group, color, from, to }) => (
                        <li key={groupId}>
                          <Chips label={t.group}><GroupChip color={color}>{group}</GroupChip></Chips>
                          <span>{categoryAccessLabel(language, from)} → {categoryAccessLabel(language, to)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ))}
            </div>
          </>
        ))}
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{t.cancel}</Button>
        <Button variant="primary" type="submit" disabled={!target || state.kind === 'saving'}>
          {state.kind === 'saving' ? t.moving : t.move}
        </Button>
      </Actions>
    </form>
  );
}
