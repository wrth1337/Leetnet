// Puts `text` on the clipboard. false: the browser allowed neither way, the user has to copy by hand.
export async function copyText(text: string): Promise<boolean> {
  try {
    // The clipboard API needs a secure context; on a plain-http LAN address the fallback below applies.
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused: try the fallback.
  }
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.className = 'visually-hidden';
  // Inside an open modal dialog only its own content can be selected.
  (focused?.closest('dialog') ?? document.body).append(field);
  // Neither step may move the page: the field sits at the end of the document.
  field.focus({ preventScroll: true });
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  focused?.focus({ preventScroll: true });
  return copied;
}
