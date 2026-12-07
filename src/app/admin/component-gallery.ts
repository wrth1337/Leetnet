import 'server-only';

// The component gallery is a tool for building LANtern: it exists in development and, with
// LANTERN_COMPONENT_GALLERY=1, in tests. A normal installation neither links nor serves it.
export function componentGalleryEnabled(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.LANTERN_COMPONENT_GALLERY === '1';
}
