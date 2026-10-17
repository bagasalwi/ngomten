/**
 * In-app confirmation (shadcn AlertDialog) in place of window.confirm: `await confirmAction({...})`
 * resolves true when the person confirms. ConfirmHost (mounted once in the root layout) renders it.
 */
export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for deleting or other irreversible actions. */
  destructive?: boolean;
}

interface Pending extends ConfirmOptions { resolve: (confirmed: boolean) => void }

class ConfirmState {
  current = $state<Pending | null>(null);
}
export const confirmState = new ConfirmState();

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    // A second request replaces an unanswered one, which counts as cancelled.
    confirmState.current?.resolve(false);
    confirmState.current = { ...options, resolve };
  });
}

export function settleConfirm(confirmed: boolean) {
  const pending = confirmState.current;
  confirmState.current = null;
  pending?.resolve(confirmed);
}
