// Images of pages. In the text of a page an image is written as `![alternative text](image:42 "caption"){medium}`:
// the caption is optional, `{small}` and `{medium}` set the size, without either it takes the full width. The number
// names an image of that page; other addresses are never shown as images.

export const maximumPageImageBytes = 10 * 1024 * 1024;
// How long an image stays that no page holds or names: time to undo removing it, or to finish writing a new page.
export const unusedPageImageHours = 24;

export const pageImageSizes = ['full', 'medium', 'small'] as const;
export type PageImageSize = (typeof pageImageSizes)[number];

// Brackets, backslashes and line breaks would end or break the reference, so the alternative text holds none.
// What a view needs of an image of the page it shows.
export type PageImageInfo = { id: string; width: number; height: number };

export const imageAlternative = (input: string) =>
  input.replaceAll('\\', '').replaceAll('[', '(').replaceAll(']', ')').replace(/\s+/g, ' ').trim();

export const imageReference = (id: string, alternative: string, size: PageImageSize) =>
  `![${imageAlternative(alternative)}](image:${id})${size === 'full' ? '' : `{${size}}`}`;

// The alternative text holds no brackets and no line break, which also keeps the search linear.
const reference = /!\[[^[\]\n]*\]\(image:([1-9]\d{0,17})(?=[ )])/g;

export function referencedImageIds(body: string): string[] {
  return [...new Set(Array.from(body.matchAll(reference), (match) => match[1]!))];
}
