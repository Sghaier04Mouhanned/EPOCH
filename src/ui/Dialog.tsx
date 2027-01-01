// A modal built on the native <dialog>: the browser traps focus, closes on
// Escape and draws the backdrop. It floats, so it is the one place a panel
// carries a shadow. It rises in as it opens (CSS) and fades out before it
// closes, Escape included.

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Matches .dialog.is-closing. */
const CLOSE_MS = 150;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Dialog(props: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = `dialog-${props.title.replace(/\W+/g, '-').toLowerCase()}`;
  const [closing, setClosing] = useState(false);
  /** The press now ending began on the backdrop. */
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open) {
      setClosing(false);
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;
    if (reducedMotion()) {
      dialog.close();
      return;
    }
    // Fade out first; the content stays until the dialog has really closed.
    setClosing(true);
    const timer = window.setTimeout(() => {
      dialog.close();
      setClosing(false);
    }, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      className={`dialog${props.wide ? ' dialog-wide' : ''}${closing ? ' is-closing' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Escape: close through the same fade as everything else.
        e.preventDefault();
        props.onClose();
      }}
      onClose={() => {
        // The browser closed it by itself (a second Escape can skip onCancel): keep the state in step.
        if (props.open) props.onClose();
      }}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === ref.current;
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside its content) closes it. Selecting text in a
        // field and letting go outside is not one: that press began inside.
        if (e.target === ref.current && pressedOutside.current) props.onClose();
      }}
    >
      <div className="dialog-body">
        <h2 id={titleId} className="dialog-title">
          {props.title}
        </h2>
        {(props.open || closing) && props.children}
      </div>
    </dialog>
  );
}
