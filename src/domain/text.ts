// How the length of entered text is counted, in the browser, on the server and in step with the database.

// Forms send line breaks as CRLF; one character each keeps limits in step with the counters.
export const normalizeLineBreaks = (text: string) => text.replace(/\r\n?/g, '\n');

// What is stored of a text with several lines.
export const cleanText = (text: string) => normalizeLineBreaks(text).trim();

// Counts code points like PostgreSQL length(), so an emoji is one character here and there.
export const characterCount = (text: string) => Array.from(text).length;
