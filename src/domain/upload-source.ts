// Whether a file chosen again continues an upload: the same name, size and modification time as when the upload
// began. The browser reveals nothing else about a file before reading it.
export type UploadSource = { name: string; size: number; lastModified: number };

export const isSameUploadSource = (upload: UploadSource, file: UploadSource) =>
  upload.name === file.name && upload.size === file.size && upload.lastModified === file.lastModified;
