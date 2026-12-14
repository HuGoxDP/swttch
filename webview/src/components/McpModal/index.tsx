import { useEffect, useRef, useState } from 'react';
import { Portal } from '@/components/Portal';
import { McpManager } from './McpManager';

interface Props {
  onClose: () => void;
}

/** Dialog chrome (scrim, focus trap, busy lock) around {@link McpManager}. */
export function McpModal(props: Props) {
  const { onClose } = props;
  // While an add/edit submit is in flight, the whole modal is locked: no input
  // edits, no closing, no other actions. The manager reports its busy state here.
  const [formBusy, setFormBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Focus trap for the lifetime of the modal. The chat input underneath runs
  // auto-focus timers (session change, window focus, …) that pull focus to
  // its textarea, and the window-focus one fires while activeElement is
  // document.body — where focus lands after a click on a non-focusable area
  // inside this modal. Without a trap, coming back to the window after such a
  // click yanks focus to the background composer. Mirrors ConfirmDialog:
  // remember the opener, pull focus back if it escapes while open, and
  // restore it on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleFocusIn = (e: FocusEvent) => {
      const dialog = dialogRef.current;
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) {
        dialog.focus();
      }
    };
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay-scrim"
        onClick={(e) => {
          if (formBusy) return; // locked while a save is in flight
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div ref={dialogRef}
             tabIndex={-1}
             className={`w-full max-w-lg bg-surface-raised border border-border-default rounded-xl shadow-2xl overflow-hidden flex flex-col focus:outline-none ${formBusy ? 'pointer-events-none' : ''}`}
             style={{
               maxHeight: 'min(50rem, calc(88vh / var(--ui-zoom, 1)))',
               minHeight: 'min(32rem, calc(88vh / var(--ui-zoom, 1)))',
             }}>
          <McpManager onClose={onClose} onBusyChange={setFormBusy} />
        </div>
      </div>
    </Portal>
  );
}
