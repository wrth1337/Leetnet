// Whether a request comes from a page of this app: its Origin names the protocol and host it was sent to.
export function isSameOrigin(origin: string | null | undefined, protocol: string, host: string | null | undefined): boolean {
  return Boolean(host) && origin === `${protocol}//${host}`;
}
