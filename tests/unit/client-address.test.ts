import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientAddressHeader, createClientReader, ownNetworks, parseTrustedProxies, stampClient } from '../../src/server/client-address';

const request = (remoteAddress: string | undefined, headers: Record<string, string> = {}) =>
  ({ headers: { ...headers }, socket: { remoteAddress } });
const forwarded = (chain: string, protocol?: string) =>
  ({ 'x-forwarded-for': chain, ...(protocol === undefined ? {} : { 'x-forwarded-proto': protocol }) });

test('Addresses and networks of both families are accepted, separated by commas or spaces.', () => {
  const trusted = parseTrustedProxies(' 10.0.0.5, 172.18.0.0/16 fd00::/8,::1 ');
  for (const [address, family] of [['10.0.0.5', 'ipv4'], ['172.18.200.1', 'ipv4'], ['fd12::1', 'ipv6'], ['::1', 'ipv6']] as const) {
    assert.equal(trusted.check(address, family), true, address);
  }
  assert.equal(trusted.check('10.0.0.6', 'ipv4'), false);
  assert.equal(trusted.check('172.19.0.1', 'ipv4'), false);
  for (const empty of [undefined, '', ' , ']) assert.equal(parseTrustedProxies(empty).rules.length, 0);
});

test('An invalid entry is refused instead of being left out.', () => {
  for (const entry of ['proxy.lan', '10.0.0', '10.0.0.1/33', 'fd00::/129', '10.0.0.0/', '10.0.0.0/8/8', '10.0.0.1:80', '*']) {
    assert.throws(() => parseTrustedProxies(`10.0.0.5, ${entry}`), /Invalid LEETNET_TRUSTED_PROXIES/, entry);
  }
});

test('Without a trusted proxy the headers are ignored.', () => {
  for (const list of [undefined, '10.0.0.5']) {
    assert.deepEqual(createClientReader(list)(request('192.168.1.20', forwarded('10.9.9.9', 'https'))),
      { address: '192.168.1.20', protocol: 'http' });
  }
});

test('A trusted proxy names the client and the protocol, whatever the client made up before.', () => {
  const read = createClientReader('10.0.0.5, 10.0.1.0/24');
  const from = (chain: string, protocol?: string) => read(request('::ffff:10.0.0.5', forwarded(chain, protocol)));
  assert.deepEqual(from('192.168.1.20', 'https'), { address: '192.168.1.20', protocol: 'https' });
  // The client sent an address of its own, the proxy appended the real one.
  assert.equal(from('10.9.9.9, 192.168.1.20').address, '192.168.1.20');
  // A chain of two proxies, and a client that claims to be one of them.
  assert.equal(from('192.168.1.20, 10.0.1.7').address, '192.168.1.20');
  assert.equal(from('10.0.1.9, 192.168.1.20, 10.0.1.7').address, '192.168.1.20');
  // A client inside the trusted network itself.
  assert.equal(from('10.0.1.8, 10.0.1.7').address, '10.0.1.8');
  // Nothing readable: the last address that is certain.
  for (const chain of ['', 'unknown', '192.168.1.20, garbage']) assert.equal(from(chain).address, '10.0.0.5', chain);
  assert.equal(from('garbage, 10.0.1.7').address, '10.0.1.7');
  // Ports and mapped addresses name the same client.
  for (const chain of ['192.168.1.20:5123', '::ffff:192.168.1.20']) assert.equal(from(chain).address, '192.168.1.20', chain);
  assert.equal(from('[fd00::20]:5123').address, 'fd00::20');
  // A value the client sent in front of the proxy's does not count.
  assert.equal(from('192.168.1.20', 'https, http').protocol, 'http');
  for (const protocol of [undefined, '', 'ws', 'javascript']) assert.equal(from('192.168.1.20', protocol).protocol, 'http');
});

test('The request carries only the decided values onwards.', () => {
  const sent = request('192.168.1.20', {
    ...forwarded('10.9.9.9', 'https'), [clientAddressHeader]: '10.9.9.9',
    'x-forwarded-host': 'evil.lan', 'x-forwarded-port': '443', forwarded: 'for=10.9.9.9', host: 'leetnet.lan',
  });
  stampClient(sent as never, createClientReader(undefined)(sent));
  assert.deepEqual(sent.headers, {
    [clientAddressHeader]: '192.168.1.20', 'x-forwarded-for': '192.168.1.20', 'x-forwarded-proto': 'http', host: 'leetnet.lan',
  });
});

test('The own networks are those of the interfaces without loopback, and a list built from them is accepted.', () => {
  const card = (cidr: string | null, internal = false) =>
    ({ address: '', netmask: '', family: 'IPv4' as const, mac: '', internal, cidr });
  const networks = ownNetworks({
    lo: [card('127.0.0.1/8', true)], eth0: [card('172.18.0.3/16'), card('fe80::42/64'), card(null)], down: undefined,
  });
  assert.deepEqual(networks, ['172.18.0.3/16', 'fe80::42/64']);
  const read = createClientReader(networks.join(' '));
  assert.equal(read(request('172.18.0.2', forwarded('192.168.1.20', 'https'))).protocol, 'https');
  assert.equal(read(request('192.168.1.20', forwarded('10.9.9.9', 'https'))).protocol, 'http');
});
