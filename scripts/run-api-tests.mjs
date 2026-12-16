import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiPort = 3001;
const server = spawn(process.execPath, ["server/index.mjs"], {
  cwd: root,
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "development",
    HOST: "127.0.0.1",
    API_PORT: String(apiPort),
    APP_ORIGIN: "http://127.0.0.1:5173",
    SERVE_WEBSITE: "0",
    DATABASE_URL: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOutput = "";
server.stdout.on("data", (chunk) => {
  serverOutput += chunk;
});
server.stderr.on("data", (chunk) => {
  serverOutput += chunk;
});

function portIsOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: apiPort });
    const close = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => close(true));
    socket.once("error", () => close(false));
  });
}

async function stopServer() {
  if (server.exitCode !== null || server.signalCode !== null) return;
  server.kill("SIGTERM");
  const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
  timer.unref();
  await once(server, "exit");
  clearTimeout(timer);
}

let exitCode = 1;
try {
  const deadline = Date.now() + 30_000;
  while (true) {
    if (server.exitCode !== null)
      throw new Error(
        `Local API exited before becoming healthy.\n${serverOutput}`,
      );
    if (await portIsOpen()) break;
    if (Date.now() >= deadline)
      throw new Error(`Local API did not become healthy.\n${serverOutput}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const result = await new Promise((resolve, reject) => {
    const runner = spawn(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["--no-install", "@usebruno/cli@4.4.0", "run", "--env", "local"],
      {
        cwd: path.join(root, "api-tests"),
        env: process.env,
        stdio: "inherit",
      },
    );
    runner.on("error", reject);
    runner.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  exitCode = result;
} catch (error) {
  console.error(error.message);
} finally {
  await stopServer();
}
process.exitCode = exitCode;
