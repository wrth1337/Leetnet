import type { FileKind } from '@/domain/file-kind';
import { ArchiveIcon, FileIcon, ImageFileIcon, PdfFileIcon, ProgramFileIcon, TextFileIcon, VideoFileIcon } from '@/ui/icons';

const icons: Record<FileKind, () => React.ReactNode> = {
  archive: ArchiveIcon,
  text: TextFileIcon,
  pdf: PdfFileIcon,
  video: VideoFileIcon,
  image: ImageFileIcon,
  program: ProgramFileIcon,
  other: FileIcon,
};

// The icon tile in front of a file name. Shape and colour follow the kind; the name's extension says it in words.
export function FileTypeTile({ kind }: { kind: FileKind }) {
  const Icon = icons[kind];
  return <span className="file-tile" data-kind={kind}><Icon /></span>;
}
