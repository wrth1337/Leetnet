// Images of pages. In the text of a page an image is written as `![alternative text](image:42 "caption"){medium}`:
// the caption is optional, `{small}` and `{medium}` set the size, without either it takes the full width. The number
// names an image of that page; other addresses are never shown as images.

export const maximumPageImageBytes = 10 * 1024 * 1024;

// The alternative text holds no brackets and no line break, which also keeps the search linear.
const reference = /!\[[^[\]\n]*\]\(image:([1-9]\d{0,17})(?=[ )])/g;

export function referencedImageIds(body: string): string[] {
  return [...new Set(Array.from(body.matchAll(reference), (match) => match[1]!))];
}
