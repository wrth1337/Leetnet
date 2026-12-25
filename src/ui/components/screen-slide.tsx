'use client';

// The pieces of the projector view: a slide (what kind of content on top, the content below, filling the window),
// its entries and tiles, and the bar of totals under it.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

// `columns` puts the entries side by side on a wide picture.
export function ScreenSlide({ label, heading, columns, children }: {
  label: string;
  // Names what the content below belongs to, such as a tournament.
  heading?: string; columns?: boolean; children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="screen-slide" aria-labelledby={id}>
      <h1 className="screen-slide-label" id={id}>{label}</h1>
      {heading && <h2 className="screen-title screen-slide-heading">{heading}</h2>}
      {columns ? <div className="screen-columns">{children}</div> : children}
    </section>
  );
}

// One entry on a slide: a heading that is read from the back of the hall, with a line above and text below.
// Several titles, as for things that run at the same time, are listed one below the other in a smaller size.
export function ScreenEntry({ overline, title, options, more, meta, children }: {
  overline?: string; title: string | readonly string[];
  // The answers to choose from, below a question.
  options?: readonly string[];
  // What the list of titles leaves out, on its own line.
  more?: string | null;
  meta?: string | null; children?: ReactNode;
}) {
  const titles = typeof title === 'string' ? [title] : title;
  return (
    <div className="screen-entry">
      {overline && <p className="screen-overline">{overline}</p>}
      {titles.length === 1 ? <h2 className="screen-title">{titles[0]}</h2> : (
        <ul className="screen-titles">{titles.map((each, index) => <li key={index}><h2 className="screen-title">{each}</h2></li>)}</ul>
      )}
      {options && <ul className="screen-options">{options.map((option, index) => <li key={index}>{option}</li>)}</ul>}
      {more && <p className="screen-meta">{more}</p>}
      {meta && <p className="screen-meta">{meta}</p>}
      {children && <p className="screen-text">{children}</p>}
    </div>
  );
}

// A longer text such as a page. Nobody scrolls a projector: what does not fit is cut and `cut` says so.
export function ScreenDocument({ cut, children }: { cut: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const element = box.current;
    const hint = note.current;
    if (!element || !hint) return;
    // Measured without the note: it takes room itself, so a page that fits would otherwise stay cut once it showed.
    const measure = () => {
      hint.hidden = true;
      const cutOff = element.scrollHeight > element.clientHeight + 1;
      hint.hidden = !cutOff;
      setOverflows(cutOff);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // An image that arrives changes the height of the text, not of the box. Its load event does not bubble.
    element.addEventListener('load', measure, true);
    measure();
    // A font that arrives late changes the height of the text without resizing a box that is already squeezed.
    void document.fonts.ready.then(measure);
    return () => {
      observer.disconnect();
      element.removeEventListener('load', measure, true);
    };
  }, [children]);
  return (
    <>
      <div ref={box} className="screen-document">{children}</div>
      <p ref={note} className="screen-meta" hidden={!overflows}>{cut}</p>
    </>
  );
}

export type ScreenFigure = { key: string; value: string; label: string; detail?: string };

// A few large numbers side by side.
export function ScreenTiles({ figures }: { figures: readonly ScreenFigure[] }) {
  return (
    <ul className="screen-tiles">
      {figures.map(({ key, value, label, detail }) => (
        <li key={key} className="screen-tile">
          <span className="screen-tile-value">{value}</span>
          <span className="screen-tile-label">{label}</span>
          {detail && <span className="screen-meta">{detail}</span>}
        </li>
      ))}
    </ul>
  );
}

// Totals that stay in sight below the slides.
export function ScreenBar({ label, figures }: { label: string; figures: readonly ScreenFigure[] }) {
  return (
    <ul className="screen-bar" aria-label={label}>
      {figures.map((figure) => <li key={figure.key}><strong>{figure.value}</strong> {figure.label}</li>)}
    </ul>
  );
}
