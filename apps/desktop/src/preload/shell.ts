import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type ShellApi } from '../shared/ipc';

/** Subscribes to a main -> shell event and returns the unsubscribe function. */
function subscribe(channel: string, listener: (payload: never) => void): () => void {
  // Payloads originate from our own main process and are typed by the ShellApi contract.
  const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => listener(payload as never);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

// The shell is our own trusted code, but it still receives the smallest possible surface:
// no generic invoke/send, no ipcRenderer, no Node. Every call maps to exactly one channel.
const api: ShellApi = {
  joinSession: (code) => ipcRenderer.invoke(IPC.joinSession, { code }),
  getHints: () => ipcRenderer.invoke(IPC.getHints),
  getState: () => ipcRenderer.invoke(IPC.getState),
  setLayout: (payload) => ipcRenderer.send(IPC.setLayout, payload),
  navigateSite: (payload) => ipcRenderer.invoke(IPC.siteNavigate, payload),
  copyFromEditor: (text) => ipcRenderer.invoke(IPC.clipboardCopy, { text }),
  pasteIntoEditor: () => ipcRenderer.invoke(IPC.clipboardPaste),
  loadDocument: (panelId) => ipcRenderer.invoke(IPC.documentLoad, { panelId }),
  submitDocument: (payload) => ipcRenderer.invoke(IPC.documentSubmit, payload),
  saveDocument: (payload) => ipcRenderer.invoke(IPC.documentSave, payload),
  loadResearch: () => ipcRenderer.invoke(IPC.researchLoad),
  updateResearch: (payload) => ipcRenderer.invoke(IPC.researchUpdate, payload),
  openResearchSource: (id) => ipcRenderer.invoke(IPC.researchOpen, { id }),
  onNotice: (listener) => subscribe(IPC.notice, listener),
  onSiteState: (listener) => subscribe(IPC.siteState, listener),
  onClipboardState: (listener) => subscribe(IPC.clipboardState, listener),
};

contextBridge.exposeInMainWorld('focuslock', api);
