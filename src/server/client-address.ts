// The server entry writes the address of the TCP connection into this request header and replaces whatever
// the client sent under the same name. Route handlers have no other access to the address.
export const clientAddressHeader = 'x-leetnet-client-address';
