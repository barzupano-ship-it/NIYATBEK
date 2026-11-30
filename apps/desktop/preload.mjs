import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('smartparkDesktop', {
  isDesktop: true,
});
