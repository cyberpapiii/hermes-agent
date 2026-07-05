"use strict"

const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawn } = require("child_process")

const DESKTOP_ROOT = path.resolve(__dirname, "..")
const REPO_ROOT = path.resolve(DESKTOP_ROOT, "..", "..")
const HOME = os.homedir()
const HERMES_HOME = process.env.HERMES_HOME || path.join(HOME, ".hermes")
const HERMES_ROOT = process.env.HERMES_DESKTOP_HERMES_ROOT || path.join(HERMES_HOME, "hermes-agent")
const USER_DATA_DIR = process.env.HERMES_DESKTOP_USER_DATA_DIR || path.join(HERMES_HOME, "dev-desktop-user-data")
const DEV_DOCK_ICON = path.join(DESKTOP_ROOT, "assets", "dev-icon-inverted.png")

const venvPython = path.join(HERMES_ROOT, "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python")

const env = {
  ...process.env,
  HERMES_HOME,
  HERMES_CODEX_TTFB_STRICT: process.env.HERMES_CODEX_TTFB_STRICT || "1",
  HERMES_DESKTOP_HERMES_ROOT: HERMES_ROOT,
  HERMES_DESKTOP_USER_DATA_DIR: USER_DATA_DIR,
  HERMES_DESKTOP_DEV_DOCK_ICON: process.env.HERMES_DESKTOP_DEV_DOCK_ICON || DEV_DOCK_ICON
}

// The desktop launcher injects <root>/venv site-packages for source roots.
// Pinning the matching interpreter prevents Python 3.12 .venv + Python 3.11
// venv package mixing when both environments exist in a developer checkout.
if (!process.env.HERMES_DESKTOP_PYTHON && fs.existsSync(venvPython)) {
  env.HERMES_DESKTOP_PYTHON = venvPython
}

fs.mkdirSync(USER_DATA_DIR, { recursive: true })

console.log(`[dev-local] Hermes home: ${HERMES_HOME}`)
console.log(`[dev-local] Hermes root: ${HERMES_ROOT}`)
console.log(`[dev-local] User data: ${USER_DATA_DIR}`)
if (env.HERMES_DESKTOP_PYTHON) {
  console.log(`[dev-local] Python: ${env.HERMES_DESKTOP_PYTHON}`)
}
console.log(`[dev-local] Dock icon: ${env.HERMES_DESKTOP_DEV_DOCK_ICON}`)

const child = spawn("npm", ["run", "dev"], {
  cwd: DESKTOP_ROOT,
  env,
  stdio: "inherit",
  shell: process.platform === "win32"
})

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }

  process.exit(code ?? 0)
})
