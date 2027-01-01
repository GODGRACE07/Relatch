import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const npmCommand = isWindows ? "npm.cmd" : "npm";

const bridge = spawn(process.execPath, ["bridge/server.mjs"], {
  cwd: root,
  env: process.env,
  stdio: "inherit",
});
const frontend = spawn(npmCommand, ["run", "dev"], {
  cwd: root,
  env: process.env,
  stdio: "inherit",
  shell: isWindows,
});

let shuttingDown = false;
function stopAll(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of [bridge, frontend]) {
    if (!child.killed && child.exitCode === null) child.kill("SIGTERM");
  }
  process.exitCode = code;
}

for (const child of [bridge, frontend]) {
  child.on("error", (error) => {
    process.stderr.write(`Failed to start Relatch process: ${error.message}\n`);
    stopAll(1);
  });
  child.on("exit", (code, signal) => {
    if (!shuttingDown) {
      const exitCode = code ?? (signal ? 1 : 0);
      stopAll(exitCode);
    }
  });
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
