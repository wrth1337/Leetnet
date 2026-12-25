'use client';

// An image in the text of a page, and the large view it opens. The large view shows all images of the text, one at a
// time: Escape closes it, the arrow keys, the buttons and a swipe go to the previous and next one.
import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { PageImageSize } from '@/domain/page-images';
import { Button, IconButton } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { useTexts } from '@/ui/i18n/language-provider';
import { ChevronLeftIcon, ChevronRightIcon } from '@/ui/icons';

export type ViewerImage = { src: string; width: number; height: number; alternative: string; caption: string | null };

const OpenContext = createContext<((position: number) => void) | null>(null);

// A finger has to travel this far sideways to turn the image.
const swipeDistance = 40;

export function ImageViewer({ images, children }: { images: readonly ViewerImage[]; children: ReactNode }) {
  const texts = useTexts().content.imageView;
  const [position, setPosition] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const open = position !== null && position < images.length;
  const close = useRef<HTMLButtonElement>(null);
  // Runs after the dialog has opened and focused its first button, an arrow whose tooltip would cover the picture.
  useEffect(() => { if (open) close.current?.focus(); }, [open]);
  const many = images.length > 1;
  // Past the last image comes the first again, so no button is ever disabled under the focus.
  const turn = (step: number) => setPosition((current) => (current === null ? null : (current + step + images.length) % images.length));

  useEffect(() => {
    if (!open || !many) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') turn(-1);
      else if (event.key === 'ArrowRight') turn(1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function swipe(event: PointerEvent) {
    const from = start.current;
    start.current = null;
    if (!from || !many) return;
    const across = event.clientX - from.x;
    if (Math.abs(across) >= swipeDistance && Math.abs(across) > Math.abs(event.clientY - from.y)) turn(across < 0 ? 1 : -1);
  }

  const image = open ? images[position]! : null;
  return (
    <OpenContext.Provider value={setPosition}>
      {children}
      <Dialog open={open} size="image" title={image && many ? texts.position(position! + 1, images.length) : texts.title}
        onClose={() => setPosition(null)}>
        {image && (
          <>
            <div className="image-view" onPointerCancel={() => { start.current = null; }} onPointerUp={swipe}
              onPointerDown={(event) => { start.current = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null; }}>
              <img key={image.src} src={image.src} width={image.width} height={image.height} alt={image.alternative} draggable={false} />
            </div>
            {image.caption && <p className="image-view-caption">{image.caption}</p>}
            <div className="dialog-actions image-view-actions">
              {many && (
                <span className="image-view-turn">
                  <IconButton label={texts.previous} onClick={() => turn(-1)}><ChevronLeftIcon /></IconButton>
                  <IconButton label={texts.next} onClick={() => turn(1)}><ChevronRightIcon /></IconButton>
                </span>
              )}
              <Button ref={close} type="button" onClick={() => setPosition(null)}>{texts.close}</Button>
            </div>
          </>
        )}
      </Dialog>
    </OpenContext.Provider>
  );
}

// `image` null: there is no such image on this page. `position` null: the image does not open.
// Only spans and a button, because an image may stand inside a paragraph or a list item.
export function PageImage({ image, alternative, size, position }: {
  image: ViewerImage | null; alternative: string; size: PageImageSize; position: number | null;
}) {
  const texts = useTexts().content.imageView;
  const open = useContext(OpenContext);
  const [failed, setFailed] = useState<string | null>(null);
  const element = useRef<HTMLImageElement>(null);
  const src = image?.src;

  // A load that failed before React took over the page reports no error again.
  useEffect(() => {
    const picture = element.current;
    if (src && picture?.complete && picture.naturalWidth === 0) setFailed(src);
  }, [src]);

  if (!image || failed === image.src) {
    return (
      <span className={`page-image page-image-${size} page-image-missing`}>
        <strong>{texts.unavailable}</strong>
        {alternative && <span>{alternative}</span>}
      </span>
    );
  }
  const picture = (
    <img ref={element} src={image.src} width={image.width} height={image.height} alt={alternative} loading="lazy"
      onError={() => setFailed(image.src)} />
  );
  return (
    <span className={`page-image page-image-${size}`}>
      {position === null || !open ? picture : (
        <button type="button" className="page-image-open" aria-label={texts.enlarge(alternative)} onClick={() => open(position)}>
          {picture}
        </button>
      )}
      {image.caption && <span className="page-image-caption">{image.caption}</span>}
    </span>
  );
}
