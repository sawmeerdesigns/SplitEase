// Adapted from BoardUI (MIT), components/base/modal/modal.tsx (AlertDialog). See ./LICENSE-BoardUI.
import { useState } from 'react';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Icon } from '@/shared/components/icons';
import { FOCUS } from './Sidebar';

export interface ConfirmRequest { title: string; message: string; resolve: (ok: boolean) => void }

/**
 * The desktop face of ui.tsx confirm(): an alert dialog over a dimmed page. Focus is trapped inside and
 * starts on Cancel; Escape cancels; a press on the backdrop does nothing (it asks for an answer).
 */
// ponytail: confirm() has no severity argument, so destructive asks are told apart by their wording.
const DANGER = /delete|remove|log out|reset|reject|unsynced/i;

export function ConfirmDialog({ request, onDone }: { request: ConfirmRequest | null; onDone: (ok: boolean) => void }) {
  // Keep the text while the panel fades out after an answer.
  const [shown, setShown] = useState(request);
  if (request && request !== shown) setShown(request);
  const danger = DANGER.test(shown?.title ?? '');
  return (
    <ModalOverlay
      isOpen={!!request}
      onOpenChange={(open) => !open && onDone(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/70 p-6 transition-opacity duration-150 data-[entering]:opacity-0 data-[exiting]:opacity-0"
    >
      <Modal className="w-full max-w-[400px] outline-none transition-[opacity,transform] duration-150 ease-out data-[entering]:scale-95 data-[entering]:opacity-0 data-[exiting]:scale-95 data-[exiting]:opacity-0 motion-reduce:data-[entering]:scale-100 motion-reduce:data-[exiting]:scale-100">
        <Dialog role="alertdialog" aria-describedby={shown?.message ? 'confirm-message' : undefined} className="flex flex-col gap-2 rounded-xl bg-surface p-5 outline-none">
          <span className={`mb-1 flex h-10 w-10 items-center justify-center rounded-full ${danger ? 'bg-owe/10' : 'bg-brand/10'}`}>
            <Icon name={danger ? 'alert-circle' : 'help-circle'} size={20} color={danger ? '#e47a73' : '#447acb'} />
          </span>
          <Heading slot="title" className="text-base font-semibold text-ink">{shown?.title}</Heading>
          {!!shown?.message && <p id="confirm-message" className="whitespace-pre-line text-sm text-muted">{shown.message}</p>}
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button autoFocus onPress={() => onDone(false)} className={`h-9 cursor-pointer rounded-lg bg-surface-2 px-4 text-sm font-semibold text-ink transition-colors hover:bg-line ${FOCUS}`}>
              Cancel
            </Button>
            <Button onPress={() => onDone(true)} className={`h-9 cursor-pointer rounded-lg px-4 text-sm font-semibold transition-colors ${danger ? 'bg-owe/10 text-owe hover:bg-owe/20' : 'bg-ink text-canvas hover:opacity-90'} ${FOCUS}`}>
              OK
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
