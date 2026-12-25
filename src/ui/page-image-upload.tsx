'use client';

// Adds images to the text of a page: chosen with the button, dropped on the text field or pasted from the clipboard.
// A placeholder in the text shows the progress of each upload. A dialog then asks for the alternative text and the
// size and puts the reference in its place.
import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type RefObject } from 'react';
import { blockPadding } from '@/domain/markdown-format';
import { imageAlternative, imageReference, maximumPageImageBytes, pageImageSizes, type PageImageInfo, type PageImageSize } from '@/domain/page-images';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { FormField } from '@/ui/components/form';
import { Select } from '@/ui/components/select';
import { carriesFiles } from '@/ui/files/drop-target';
import { useTexts } from '@/ui/i18n/language-provider';

// `marker` is what stands for the upload in the text right now, `before` and `after` the line breaks added around it.
type Upload = { number: number; name: string; marker: string; before: string; after: string; request?: XMLHttpRequest };
type Uploaded = { upload: Upload; id: string };

const accepted = 'image/png,image/jpeg,image/gif,image/webp';

export function usePageImages({ textarea, pageId, onText }: {
  textarea: RefObject<HTMLTextAreaElement | null>;
  // Null while the page has not been saved yet.
  pageId: string | null;
  onText: (text: string) => void;
}) {
  const allTexts = useTexts();
  const texts = allTexts.content.editor.image;
  const serverTexts = allTexts.content.server.image;
  const unreachable = allTexts.common.unreachable;
  const uploads = useRef(new Set<Upload>());
  const count = useRef(0);
  const chooser = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);
  const [uploaded, setUploaded] = useState<Uploaded[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  // The images uploaded here, so that the preview can show them before the page is loaded again.
  const [added, setAdded] = useState<PageImageInfo[]>([]);

  useEffect(() => {
    const running = uploads.current;
    return () => running.forEach((upload) => upload.request?.abort());
  }, []);

  // Puts `next` where the placeholder stands; null removes it together with its line breaks. False if the writer has
  // removed or changed the placeholder, which leaves the text alone.
  function replace(upload: Upload, next: string | null): boolean {
    const field = textarea.current;
    const at = field?.value.indexOf(upload.marker) ?? -1;
    if (!field || at < 0) return false;
    let start = at;
    let end = at + upload.marker.length;
    if (next === null) {
      if (field.value.slice(0, start).endsWith(upload.before)) start -= upload.before.length;
      if (field.value.startsWith(upload.after, end)) end += upload.after.length;
    }
    // Keeps the caret where the writer has it in the meantime. The browser's own "preserve" would select the new
    // text if the caret stood right behind the placeholder, so the next input would overwrite it.
    const inserted = next ?? '';
    const move = (position: number) => (position >= end ? position + inserted.length - (end - start)
      : position <= start ? position : start + inserted.length);
    const selection = [move(field.selectionStart), move(field.selectionEnd)] as const;
    field.setRangeText(inserted, start, end);
    field.setSelectionRange(...selection);
    if (next !== null) upload.marker = next;
    onText(field.value);
    return true;
  }

  function finish(upload: Upload) {
    uploads.current.delete(upload);
    setPending(uploads.current.size);
  }

  function fail(upload: Upload, message: string) {
    replace(upload, null);
    finish(upload);
    setFailure(`${upload.name}: ${message}`);
  }

  function send(upload: Upload, file: File) {
    const request = new XMLHttpRequest();
    upload.request = request;
    let shown = 0;
    request.upload.onprogress = (event) => {
      const percent = event.lengthComputable ? Math.floor((event.loaded / event.total) * 100) : shown;
      if (percent === shown) return;
      shown = percent;
      if (!replace(upload, texts.placeholder(upload.number, percent))) {
        // Without its placeholder the image is not wanted any more.
        request.abort();
        finish(upload);
      }
    };
    request.onload = () => {
      let data: { id?: string; width?: number; height?: number; error?: string } = {};
      try {
        data = JSON.parse(request.responseText) as typeof data;
      } catch { /* not an answer of the app */ }
      const { id, width, height } = data;
      if (request.status !== 201 || !id || !width || !height) {
        fail(upload, data.error ?? serverTexts.failed);
        return;
      }
      setAdded((current) => [...current, { id, width, height }]);
      if (replace(upload, texts.waiting(upload.number))) setUploaded((current) => [...current, { upload, id }]);
      else finish(upload);
    };
    request.onerror = () => fail(upload, unreachable);
    const form = new FormData();
    form.set('image', file);
    request.open('POST', pageId ? `/pages/images?page=${pageId}` : '/pages/images');
    request.send(form);
  }

  function add(files: Iterable<File>) {
    const field = textarea.current;
    if (!field) return;
    setFailure(null);
    for (const file of files) {
      if (file.size > maximumPageImageBytes) {
        setFailure(`${file.name}: ${serverTexts.tooLarge}`);
        continue;
      }
      const number = ++count.current;
      const { selectionStart: start, selectionEnd: end } = field;
      const upload: Upload = { number, name: file.name, marker: texts.placeholder(number, 0), ...blockPadding(field.value, start, end) };
      field.setRangeText(`${upload.before}${upload.marker}${upload.after}`, start, end, 'end');
      // The next image and the writer go on right behind the placeholder, before the line breaks after it.
      const caret = field.selectionEnd - upload.after.length;
      field.setSelectionRange(caret, caret);
      onText(field.value);
      uploads.current.add(upload);
      setPending(uploads.current.size);
      send(upload, file);
    }
  }

  // The dialog asks about one image after the other.
  function close(reference: string | null) {
    const [current, ...rest] = uploaded;
    if (!current) return;
    replace(current.upload, reference);
    finish(current.upload);
    setUploaded(rest);
    if (rest.length === 0) requestAnimationFrame(() => textarea.current?.focus());
  }

  const field = {
    // Text on the clipboard wins, as when copying from an office program, which adds a picture of the text.
    onPaste: (event: ClipboardEvent) => {
      const images = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'));
      if (images.length === 0 || event.clipboardData.types.includes('text/plain')) return;
      event.preventDefault();
      add(images);
    },
    // Only dragged files are taken over; dragging text stays with the browser.
    onDragOver: (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      add(event.dataTransfer.files);
    },
  };

  const button = (
    <>
      <Button type="button" size="sm" onClick={() => chooser.current?.click()}>{texts.button}</Button>
      <input ref={chooser} type="file" accept={accepted} multiple hidden onChange={(event) => {
        add([...event.target.files ?? []]);
        // Choosing the same file again counts as a change.
        event.target.value = '';
      }} />
    </>
  );

  const current = uploaded[0];
  const dialog = (
    <Dialog open={current !== undefined} title={texts.dialogTitle} size="sm" onClose={() => close(null)}>
      {current && <ImageDetails key={current.upload.number} name={current.upload.name} onCancel={() => close(null)}
        onInsert={(alternative, size) => close(imageReference(current.id, alternative, size))} />}
    </Dialog>
  );

  return { button, field, dialog, failure, added, pending: pending > 0 };
}

function ImageDetails({ name, onInsert, onCancel }: {
  name: string;
  onInsert: (alternative: string, size: PageImageSize) => void;
  onCancel: () => void;
}) {
  const texts = useTexts().content.editor.image;
  const [alternative, setAlternative] = useState('');
  const [size, setSize] = useState<PageImageSize>('full');
  const [missing, setMissing] = useState(false);
  const alternativeId = useId();
  const sizeId = useId();
  const input = useRef<HTMLInputElement>(null);
  // Also for the next image, when the dialog stays open.
  useEffect(() => input.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (imageAlternative(alternative) === '') setMissing(true);
    else onInsert(alternative, size);
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="form-help editor-image-name">{name}</p>
      <FormField ref={input} id={alternativeId} label={texts.alternative} help={texts.alternativeHelp} value={alternative} maxLength={200} required
        error={missing ? texts.alternativeMissing : undefined}
        onChange={(event) => { setAlternative(event.target.value); setMissing(false); }} />
      <Select id={sizeId} label={texts.size} value={size} onChange={(value) => setSize(value as PageImageSize)}
        options={pageImageSizes.map((value) => ({ value, label: texts.sizes[value] }))} />
      <div className="dialog-actions">
        <Button type="button" variant="ghost" onClick={onCancel}>{texts.discard}</Button>
        <Button type="submit" variant="primary">{texts.insert}</Button>
      </div>
    </form>
  );
}
