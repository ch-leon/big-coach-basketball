import { bus } from '../core/events';
import { saveForQuit } from '../core/save';
import { reloadApp } from './back';
import type { Nav } from './nav';
import { confirmDialog } from './parts';

export function registerSaveAndQuit(nav: Nav, reload = reloadApp): void {
  const quit = (): void => {
    const result = saveForQuit();
    if (result.kind === 'saved') {
      reload();
      return;
    }
    const dialog = result.kind === 'reopen' ? confirmDialog({
      title: 'Reopen the saved career?',
      line: 'The week could not finish. Return to the title to continue from your last save. Unsaved changes will be lost.',
      cancel: 'Keep playing',
      confirm: 'Reopen saved career',
      destructive: true,
      onConfirm: () => {
        if (result.canReopen()) reload();
        else bus.emit('ui:notify', { text: 'The saved checkpoint is no longer available to reopen.', kind: 'danger' });
      },
    }) : confirmDialog({
      title: 'Couldn’t save & quit',
      line: result.message,
      cancel: 'Keep playing',
      confirm: 'Retry save & quit',
      onConfirm: quit,
    });
    dialog.querySelector<HTMLElement>('[data-confirm="no"]')?.focus();
  };
  nav.registerScreen('quit', 'Save & quit', quit, { gear: true });
}
