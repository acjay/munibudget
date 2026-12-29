/**
 * The town chooser: a dialog around the town picker (see `TownPicker`), for changing the town being viewed and the towns
 * it is compared with from the town's own page.
 *
 * Every choice takes effect at once and leaves the dialog open. The Done button closes it, and so do the close button,
 * the Escape key and a click outside the dialog. Keyboard focus then returns to the button that opened it.
 */

import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';

import { TownPicker, type TownPickerProps } from './TownPicker.tsx';

type TownChooserProps = Omit<TownPickerProps, 'searchRef'> & {
  /** Called once the dialog has closed, however it was closed. */
  onClose: () => void;
};

export function TownChooser({ onClose, ...pickerProps }: TownChooserProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Open as a modal dialog, ready to type in. On a touch screen, focus the heading instead, because
  // focusing the search box would bring up a keyboard that covers the list.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) {
      return;
    }

    dialog.showModal();
    const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    (hasMouse ? searchRef.current : headingRef.current)?.focus();
  }, []);

  function closeDialog(): void {
    dialogRef.current?.close();
  }

  /** Closes on a click outside the dialog, which the browser reports as a click on the dialog element itself. */
  function handleDialogClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === event.currentTarget) {
      closeDialog();
    }
  }

  /** Keeps the Escape key that closes the dialog from also closing the metric drawer behind it. */
  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>): void {
    if (event.key === 'Escape') {
      event.nativeEvent.stopPropagation();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="chooser"
      aria-labelledby={headingId}
      onClick={handleDialogClick}
      onKeyDown={handleKeyDown}
      onClose={onClose}
    >
      <div className="chooser-content">
        <div className="chooser-header">
          <h2 id={headingId} ref={headingRef} tabIndex={-1}>
            Choose towns
          </h2>
          <button type="button" className="metric-drawer-close" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>
        <TownPicker {...pickerProps} searchRef={searchRef} />
        <div className="chooser-footer">
          <button type="button" className="chooser-done" onClick={closeDialog}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
