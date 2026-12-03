// Ids are positive bigints, passed around as decimal strings.

// Anything else cannot name a stored row and is rejected without a query. 18 digits always fit into bigint.
export const isEntityId = (value: unknown): boolean => typeof value === 'string' && /^[1-9]\d{0,17}$/.test(value);

// Numeric order of two valid ids, without losing precision.
export const compareEntityIds = (a: string, b: string) => (a.length - b.length) || (a < b ? -1 : a > b ? 1 : 0);
