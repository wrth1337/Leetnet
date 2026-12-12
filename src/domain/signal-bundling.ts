// Bundles repeated signals without content: the first one is sent at once, all that follow within the window
// become one at its end. So the last change is always announced, and a single one without delay.
export function bundleSignals(send: () => void, windowMs: number): () => void {
  let open = false;
  let again = false;
  const signal = () => {
    if (open) {
      again = true;
      return;
    }
    open = true;
    setTimeout(() => {
      open = false;
      if (!again) return;
      again = false;
      signal();
    }, windowMs);
    send();
  };
  return signal;
}
