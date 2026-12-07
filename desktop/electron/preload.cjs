const { contextBridge, ipcRenderer } = require("electron");
const fs = require("fs");
const path = require("path");

contextBridge.exposeInMainWorld("electronAPI", {

  getWorkspaceRoot: () => {
  return ipcRenderer.invoke("workspace:get-root");
},

getLLMStatus: () => {
  return ipcRenderer.invoke("llm:get-status");
},

onLLMStatus: (callback) => {
  const listener = (_, status) => callback(status);

  ipcRenderer.on("llm:status", listener);

  return () => {
    ipcRenderer.removeListener("llm:status", listener);
  };
},

openFolder: () => {
  return ipcRenderer.invoke("workspace:open-folder");
},

  joinPath: (...parts) => {
    return path.join(...parts);
  },

  getParentPath: (targetPath) => {
    return path.dirname(targetPath);
  },

  readDirectory: (dirPath) => {
    return fs.readdirSync(dirPath, {
      withFileTypes: true,
    });
  },

  readFile: (filePath) => {
    return fs.readFileSync(filePath, "utf8");
  },

  getDirectoryContents: (dirPath) => {
    return fs.readdirSync(dirPath, {
      withFileTypes: true,
    }).map((entry) => ({
      name: entry.name,
      isDirectory: entry.isDirectory(),
      path: path.join(dirPath, entry.name),
    }));
  },
  writeFile: (filePath, content) => {
    fs.writeFileSync(filePath, content, "utf8");
  },
  sendTerminalData: (data) => {
    ipcRenderer.send("terminal:write", data);
  },
 
  createFile: (filePath) => {
    fs.writeFileSync(filePath, "", "utf8");
  },
  
  createFolder: (folderPath) => {
    fs.mkdirSync(folderPath);
  },
  
  deletePath: (targetPath) => {
    fs.rmSync(targetPath, {
      recursive: true,
      force: true,
    });
  },
  
  renamePath: (oldPath, newPath) => {
    fs.renameSync(oldPath, newPath);
  },
  
  onTerminalData: (callback) => {
    ipcRenderer.on("terminal:data", (_, data) => {
      callback(data);
    });
  },
});
