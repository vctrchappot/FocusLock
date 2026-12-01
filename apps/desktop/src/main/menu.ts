import { Menu, app } from 'electron';

/**
 * macOS needs an Edit menu for the standard editing key equivalents (Cmd+C/V/X/A/Z) to reach
 * web contents. The roles only trigger the page's own copy/paste events, which the workspace
 * handles itself (see clipboard policy). Other platforms get no menu bar at all.
 */
export function installMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: app.name, submenu: [{ role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
      {
        label: 'Bearbeiten',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      { label: 'Fenster', submenu: [{ role: 'minimize' }, { role: 'close' }] },
    ]),
  );
}
