
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
} = require("electron");

const path = require("path");
const pty = require("node-pty");

const os = require("os");
const fs = require("fs");
const { spawn } = require("child_process");

let shell = null;
let mainWindow = null;
let llmProcess = null;
let llmStatus = "starting";
let llmStartupPromise = null;
let isAppQuitting = false;

const LLM_HOST = "127.0.0.1";
const LLM_PORT = 8080;

const MODEL_NAME =
  "mlx-community/Qwen2.5-Coder-14B-Instruct-4bit";

const homeDirectory = os.homedir();

const LLM_SERVER_PATH = path.join(
  homeDirectory,
  "mlx-llm",
  ".venv",
  "bin",
  "mlx_lm.server"
);

const MODEL_PATH = path.join(
  homeDirectory,
  ".cache",
  "huggingface",
  "hub",
  "models--mlx-community--Qwen2.5-Coder-14B-Instruct-4bit",
  "snapshots",
  "29efdbab55a161237ab1e432a3abaf6c7ae2b477"
);

function setLLMStatus(status) {
  llmStatus = status;

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("llm:status", status);
  }

  console.log("LLM status:", status);
}

async function isLLMServerReady() {
  try {
    const response = await fetch(
      `http://${LLM_HOST}:${LLM_PORT}/v1/models`
    );

    return response.ok;
  } catch {
    return false;
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function startLLMServer() {
  if (llmStartupPromise) {
    return llmStartupPromise;
  }

  llmStartupPromise = (async () => {
    setLLMStatus("starting");

    // Reuse an already-running compatible local server.
    if (await isLLMServerReady()) {
      setLLMStatus("ready");
      return;
    }

    if (!fs.existsSync(LLM_SERVER_PATH)) {
      throw new Error(
        `MLX server executable not found: ${LLM_SERVER_PATH}`
      );
    }

    if (!fs.existsSync(MODEL_PATH)) {
      throw new Error(
        `Model directory not found: ${MODEL_PATH}`
      );
    }

    llmProcess = spawn(
      LLM_SERVER_PATH,
      [
        "--model",
        MODEL_PATH,
        "--host",
        LLM_HOST,
        "--port",
        String(LLM_PORT),
      ],
      {
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let processError = null;

    llmProcess.stdout.on("data", (data) => {
      console.log("[MLX]", data.toString());
    });

    llmProcess.stderr.on("data", (data) => {
      console.log("[MLX]", data.toString());
    });

    llmProcess.on("error", (error) => {
      processError = error;
      console.error("MLX startup error:", error);
    });

    llmProcess.on("exit", (code) => {
      console.log("MLX server exited:", code);

      llmProcess = null;

      if (!isAppQuitting && llmStatus === "ready") {
        setLLMStatus("error");
      }
    });

    // Allow up to five minutes for model loading.
    for (let attempt = 0; attempt < 300; attempt++) {
      if (processError) {
        throw processError;
      }

      if (await isLLMServerReady()) {
        setLLMStatus("ready");
        return;
      }

      if (!llmProcess || llmProcess.exitCode !== null) {
        throw new Error(
          "MLX server exited before becoming ready."
        );
      }

      await wait(1000);
    }

    throw new Error(
      "MLX server did not become ready within five minutes."
    );
  })();

  try {
    await llmStartupPromise;
  } catch (error) {
    console.error("Failed to start LLM:", error);
    setLLMStatus("error");
  } finally {
    llmStartupPromise = null;
  }
}

let workspaceRoot = path.resolve(__dirname, "../..");

function getShellConfiguration() {
  if (process.platform === "win32") {
    return { file: "powershell.exe", args: [] };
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
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL("http://localhost:5173");

  return mainWindow;
}

function startTerminal() {
  if (shell) {
    shell.kill();
    shell = null;
  }

  const shellConfig = getShellConfiguration();

  shell = pty.spawn(shellConfig.file, shellConfig.args, {
    name: "xterm-color",
    cols: 120,
    rows: 30,
    cwd: workspaceRoot,
    env: {
      ...process.env,
      TERM: "xterm-256color",
    },
  });

  shell.onData((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("terminal:data", data);
    }
  });

  shell.onExit(({ exitCode }) => {
    console.log("Terminal exited with code:", exitCode);
    shell = null;
  });
}

ipcMain.handle("workspace:get-root", () => {
  return workspaceRoot;
});

ipcMain.handle("llm:get-status", () => {
  return llmStatus;
});

ipcMain.handle("workspace:open-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Open Project Folder",
    properties: ["openDirectory"],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  workspaceRoot = result.filePaths[0];

  startTerminal();

  return workspaceRoot;
});

ipcMain.on("terminal:write", (_, data) => {
  if (shell) {
    shell.write(data);
  }
});

app.whenReady().then(() => {
  createWindow();
  startTerminal();
  startLLMServer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();

      if (!shell) {
        startTerminal();
      }
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  isAppQuitting = true;

  if (shell) {
    shell.kill();
    shell = null;
  }

  if (llmProcess) {
    llmProcess.kill();
    llmProcess = null;
  }
});
