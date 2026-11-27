
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const os = require("os");
const pty = require("node-pty");

let shell = null;

function getShellConfiguration() {
  if (process.platform === "win32") {
    return {
      file: "powershell.exe",
      args: [],
    };
  }

  if (process.platform === "darwin") {
    return {
      file: process.env.SHELL || "/bin/zsh",
      args: [],
    };
  }

  return {
    file: process.env.SHELL || "/bin/bash",
    args: [],
  };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,

    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadURL("http://localhost:5173");

  return win;
}

function startTerminal() {
  const shellConfig = getShellConfiguration();

  const projectRoot = path.resolve(__dirname, "../..");

  shell = pty.spawn(shellConfig.file, shellConfig.args, {
    name: "xterm-color",
    cols: 120,
    rows: 30,
    cwd: projectRoot,
    env: {
      ...process.env,
      TERM: "xterm-256color",
    },
  });

  shell.onData((data) => {
    BrowserWindow.getAllWindows().forEach((win) => {
      win.webContents.send("terminal:data", data);
    });
  });

  shell.onExit(({ exitCode }) => {
    console.log("Terminal exited with code:", exitCode);
    shell = null;
  });
}

ipcMain.on("terminal:write", (_, data) => {
  if (shell) {
    shell.write(data);
  }
});

app.whenReady().then(() => {
  createWindow();
  startTerminal();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (shell) {
    shell.kill();
    shell = null;
  }
});
