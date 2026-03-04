const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("veritasDesktop", {
  platform: process.platform,
});
