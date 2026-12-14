// What a file is, for its icon in the file lists. The extension decides, because browsers often upload with a
// generic type; the type only helps when the name says nothing.
export type FileKind = 'archive' | 'text' | 'pdf' | 'video' | 'image' | 'program' | 'other';

const extensions: Record<Exclude<FileKind, 'other'>, readonly string[]> = {
  archive: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst'],
  text: ['txt', 'md', 'log', 'cfg', 'conf', 'ini', 'json', 'xml', 'yaml', 'yml', 'csv', 'doc', 'docx', 'odt', 'rtf'],
  pdf: ['pdf'],
  video: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv', 'flv', 'm4v'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'tif', 'tiff', 'ico'],
  program: ['exe', 'msi', 'bat', 'cmd', 'com', 'ps1', 'sh', 'jar', 'apk', 'appimage', 'deb', 'rpm', 'dmg'],
};

const byExtension = new Map(Object.entries(extensions)
  .flatMap(([kind, list]) => list.map((extension) => [extension, kind as FileKind] as const)));

export function fileKind(name: string, mimeType: string): FileKind {
  const dot = name.lastIndexOf('.');
  const known = dot < 0 ? undefined : byExtension.get(name.slice(dot + 1).toLowerCase());
  if (known) return known;
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('text/')) return 'text';
  return 'other';
}
