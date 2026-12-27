// Who sent a request: the one place that decides about the client address and the protocol. What a client writes
// into X-Forwarded-For and X-Forwarded-Proto counts only if the TCP peer is one of LEETNET_TRUSTED_PROXIES.
// No 'server-only': the server entry and the unit tests run this outside of Next.js.
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { BlockList, isIP } from 'node:net';
import { networkInterfaces } from 'node:os';

// The server entry writes the client address into this request header and replaces whatever the client sent
// under the same name. Route handlers have no other access to it.
export const clientAddressHeader = 'x-leetnet-client-address';

export type Client = { address: string; protocol: 'http' | 'https' };
export type ClientReader = (request: { headers: IncomingHttpHeaders; socket: { remoteAddress?: string } }) => Client;

// Servers listening on "::" report IPv4 peers as "::ffff:10.0.0.1".
const plainAddress = (address: string) => /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1] ?? address;
const family = (address: string) => (isIP(address) === 4 ? 'ipv4' : 'ipv6');

// Addresses and networks ("10.0.0.5", "172.18.0.0/16", "fd00::/8"), separated by commas or spaces.
export function parseTrustedProxies(value: string | undefined): BlockList {
  const trusted = new BlockList();
  for (const entry of (value ?? '').split(/[\s,]+/).filter(Boolean)) {
    const [, address = '', prefix] = /^([^/]*)(?:\/(\d{1,3}))?$/.exec(entry) ?? [];
    const version = isIP(address);
    if (!version || Number(prefix ?? 0) > (version === 4 ? 32 : 128)) {
      throw new Error(`Invalid LEETNET_TRUSTED_PROXIES: "${entry}" is neither an address nor a network.`);
    }
    if (prefix === undefined) trusted.addAddress(address, family(address));
    else trusted.addSubnet(address, Number(prefix), family(address));
  }
  return trusted;
}

// The networks this process is attached to. In the Compose stack with the profile "https" the proxy lives in one of
// them, under an address that is not known beforehand.
export function ownNetworks(interfaces = networkInterfaces()): string[] {
  return Object.values(interfaces).flatMap((addresses) => addresses ?? [])
    .flatMap(({ internal, cidr }) => internal || !cidr ? [] : [cidr]);
}

// Some proxies add the port: "10.0.0.1:5000" or "[fd00::1]:5000".
function forwardedAddress(entry: string): string | null {
  const text = entry.trim();
  const address = plainAddress(/^\[(.*)\](?::\d+)?$/.exec(text)?.[1] ?? /^([\d.]+):\d+$/.exec(text)?.[1] ?? text);
  return isIP(address) ? address : null;
}

const headerValues = (value: string | string[] | undefined) => [value ?? []].flat().join(',').split(',');

export function createClientReader(trustedProxies: string | undefined): ClientReader {
  const trusted = parseTrustedProxies(trustedProxies);
  const isTrusted = (address: string) => isIP(address) !== 0 && trusted.check(address, family(address));

  return ({ headers, socket }) => {
    let address = plainAddress(socket.remoteAddress ?? '');
    // The server itself speaks plain HTTP only.
    if (!isTrusted(address)) return { address, protocol: 'http' };

    // Every proxy appends the address it saw, so the list is read from its end: the first address that is not a
    // proxy of ours is the client. Anything further left was sent by that client and may be invented.
    for (const entry of headerValues(headers['x-forwarded-for']).reverse()) {
      const next = forwardedAddress(entry);
      if (!next) break;
      address = next;
      if (!isTrusted(next)) break;
    }
    // The last value is the one of the proxy next to us.
    const protocol = headerValues(headers['x-forwarded-proto']).at(-1)!.trim().toLowerCase();
    return { address, protocol: protocol === 'https' ? 'https' : 'http' };
  };
}

// Replaces what the request says about its sender with what was decided here. Next.js takes the protocol of a
// request from X-Forwarded-Proto, which is what the origin check and the Secure flag of cookies see.
export function stampClient(request: IncomingMessage, client: Client) {
  request.headers[clientAddressHeader] = client.address;
  request.headers['x-forwarded-for'] = client.address;
  request.headers['x-forwarded-proto'] = client.protocol;
  // Not evaluated: a proxy has to pass the Host header through.
  delete request.headers['x-forwarded-host'];
  delete request.headers['x-forwarded-port'];
  delete request.headers.forwarded;
}
