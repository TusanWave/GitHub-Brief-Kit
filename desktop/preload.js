const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("brief", {
  platform: process.platform,
  generate: input => ipcRenderer.invoke("brief:generate", input),
  save: type => ipcRenderer.invoke("brief:save", type),
});
