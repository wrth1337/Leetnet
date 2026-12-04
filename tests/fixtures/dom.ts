import { JSDOM } from 'jsdom';
import type { TestContext } from 'node:test';
import type { ReactNode } from 'react';

// Renders a client component into a fresh jsdom window and lets the test act on it.
export async function renderInDom(t: TestContext, element: ReactNode) {
  const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>');
  const { window } = dom;
  const globals = { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  window.HTMLElement.prototype.scrollIntoView = () => undefined;

  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.getElementById('root')!);
  await act(async () => root.render(element));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  });

  return {
    document: window.document,
    key: (target: Element, key: string) => act(async () => {
      target.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }),
    click: (target: Element) => act(async () => (target as HTMLElement).click()),
  };
}
