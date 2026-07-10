"use strict"

const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawnSync } = require("child_process")

const args = new Set(process.argv.slice(2))

const DESKTOP_ROOT = path.resolve(__dirname, "..")
const DEV_ROOT = path.resolve(DESKTOP_ROOT, "..", "..")
const HOME = os.homedir()
const HERMES_HOME = process.env.HERMES_HOME || path.join(HOME, ".hermes")
const OFFICIAL_ROOT = process.env.HERMES_DESKTOP_HERMES_ROOT || path.join(HERMES_HOME, "hermes-agent")
const TRACE_PATH =
  process.env.HERMES_DESKTOP_UPDATE_TRACE || path.join(HERMES_HOME, "logs", "desktop-dev-update-loop.jsonl")
const LAUNCHER_APP =
  process.env.HERMES_DESKTOP_DEV_APP || path.join(HOME, "Applications", "Hermes Dev.app")

const FOCUSED_UI_TESTS = [
  "src/lib/session-usage.test.ts",
  "src/components/assistant-ui/tool/fallback-model/tool-aggregation.test.ts",
  "src/components/assistant-ui/tool/fallback-model.test.ts",
  "src/components/assistant-ui/thread/streaming.test.tsx",
  "src/components/assistant-ui/thread/timeline-data.test.ts"
]

const FORBIDDEN_PRODUCT_PATTERNS = [
  "context\\.pressure",
  "context_source",
  "context_used_estimated",
  "context_used_measured",
  "mergeContextPressure",
  "compute_context_pressure"
]

const STALE_DEV_NAME_PATTERNS = [
  "desktop-collapse-code-diffs",
  "optimize/hermes-desktop-startup-load",
  "rob/desktop-collapse-code-diffs"
]

const GENERATED_TYPESCRIPT_OUTPUT_ROOTS = ["apps/desktop/src/", "apps/shared/src/"]

function usage() {
  console.log(`Update Hermes Desktop dev after a production Hermes update.

Usage:
  npm run update:desktop-dev

What it does:
  1. Verifies the official runtime checkout and desktop-dev are clean.
  2. Rebases desktop-dev onto the current official runtime commit.
  3. Installs desktop deps only when package files changed.
  4. Runs fixed guards, typecheck, focused UI tests, diff check, and build.
  5. Opens Hermes Dev and writes a replayable JSONL trace.

Stop states:
  complete, no-op, blocked, unsafe, failed
`)
}

if (args.has("--help") || args.has("-h")) {
  usage()
  process.exit(0)
}

const runId = new Date().toISOString().replace(/[:.]/g, "-")
const startedAt = Date.now()

function ensureTraceDir() {
  fs.mkdirSync(path.dirname(TRACE_PATH), { recursive: true })
}

function writeTrace(event) {
  ensureTraceDir()
  fs.appendFileSync(
    TRACE_PATH,
    JSON.stringify({
      run_id: runId,
      timestamp: new Date().toISOString(),
      ...event
    }) + "\n"
  )
}

function tail(value, maxLines = 80) {
  const text = String(value || "").trim()
  if (!text) return ""
  return text.split(/\r?\n/).slice(-maxLines).join("\n")
}

function printCommand(cmd, cmdArgs, cwd) {
  console.log(`\n$ ${cmd} ${cmdArgs.join(" ")}`)
  console.log(`cwd: ${cwd}`)
}

function run(cmd, cmdArgs, options = {}) {
  const cwd = options.cwd || DEV_ROOT
  const started = Date.now()
  printCommand(cmd, cmdArgs, cwd)
  const result = spawnSync(cmd, cmdArgs, {
    cwd,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 16
  })

  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)

  const record = {
    type: "action",
    action: options.name || cmd,
    command: [cmd, ...cmdArgs],
    cwd,
    status: result.status === 0 ? "ok" : "failed",
    duration_ms: Date.now() - started,
    stdout_tail: tail(result.stdout),
    stderr_tail: tail(result.stderr)
  }
  writeTrace(record)

  if (result.error) {
    const error = new Error(`${cmd} failed to start: ${result.error.message}`)
    error.stopState = "failed"
    throw error
  }

  if (result.status !== 0) {
    const error = new Error(`${cmd} ${cmdArgs.join(" ")} failed with exit ${result.status}`)
    error.stopState = classifyStopState(result.stdout + "\n" + result.stderr)
    error.failureClass = classifyFailure(result.stdout + "\n" + result.stderr)
    throw error
  }

  return result.stdout || ""
}

function capture(cmd, cmdArgs, cwd = DEV_ROOT) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8
  })
  if (result.error || result.status !== 0) {
    const error = new Error(`${cmd} ${cmdArgs.join(" ")} failed`)
    error.details = (result.stdout || "") + (result.stderr || "")
    error.stopState = classifyStopState(error.details)
    error.failureClass = classifyFailure(error.details)
    throw error
  }
  return (result.stdout || "").trim()
}

function git(cwd, gitArgs) {
  return capture("git", ["-C", cwd, ...gitArgs], cwd)
}

function cleanVerifiedTypeScriptOutputs(cwd, label) {
  const output = git(cwd, ["ls-files", "--others", "--exclude-standard", "-z"])
  const untracked = output ? output.split("\0").filter(Boolean) : []
  if (untracked.length === 0) return

  const generated = untracked.filter((file) => {
    if (!GENERATED_TYPESCRIPT_OUTPUT_ROOTS.some((root) => file.startsWith(root))) return false
    if (!file.endsWith(".js")) return false

    const sourceBase = path.join(cwd, file.slice(0, -3))
    return fs.existsSync(`${sourceBase}.ts`) || fs.existsSync(`${sourceBase}.tsx`)
  })

  // Mixed untracked state remains unsafe. Cleanup is allowed only when every
  // path is a source-adjacent output from the upstream Desktop TypeScript build.
  if (generated.length !== untracked.length) return

  for (const file of generated) {
    fs.unlinkSync(path.join(cwd, file))
  }

  console.log(`\n[cleanup] Removed ${generated.length} generated TypeScript output file(s) from ${label}.`)
  writeTrace({
    type: "action",
    action: `remove verified TypeScript outputs from ${label}`,
    status: "ok",
    file_count: generated.length,
    roots: GENERATED_TYPESCRIPT_OUTPUT_ROOTS
  })
}

function classifyFailure(output) {
  const text = String(output || "").toLowerCase()
  if (text.includes("conflict") || text.includes("fix conflicts")) return "rebase_conflict"
  if (text.includes("working tree") || text.includes("local changes")) return "dirty_worktree"
  if (text.includes("cannot find module") || text.includes("failed to resolve import")) return "dependency_or_import"
  if (text.includes("test failed") || text.includes("failed |")) return "test_failure"
  if (text.includes("typescript") || text.includes("tsc")) return "typecheck_failure"
  if (text.includes("vite") || text.includes("build failed")) return "build_failure"
  return "unknown"
}

function classifyStopState(output) {
  const failureClass = classifyFailure(output)
  if (failureClass === "dirty_worktree") return "unsafe"
  if (failureClass === "rebase_conflict") return "blocked"
  return "failed"
}

function assertCondition(condition, message, stopState = "unsafe") {
  if (!condition) {
    const error = new Error(message)
    error.stopState = stopState
    throw error
  }
}

function ensureCleanGit(cwd, label) {
  const status = git(cwd, ["status", "--porcelain"])
  assertCondition(!status.trim(), `${label} is dirty:\n${status}`, "unsafe")
}

function ensureBranch(cwd, expected, label) {
  const branch = git(cwd, ["branch", "--show-current"])
  assertCondition(branch === expected, `${label} must be on ${expected}; found ${branch || "(detached)"}`, "unsafe")
}

function currentHead(cwd) {
  return git(cwd, ["rev-parse", "HEAD"])
}

function changedPackageFiles(beforeHead, afterHead) {
  if (beforeHead === afterHead) return []
  const output = git(DEV_ROOT, [
    "diff",
    "--name-only",
    `${beforeHead}..${afterHead}`,
    "--",
    "package.json",
    "package-lock.json",
    "apps/desktop/package.json",
    "apps/desktop/package-lock.json"
  ])
  return output ? output.split(/\r?\n/).filter(Boolean) : []
}

function patternFound(pattern, paths) {
  const result = spawnSync("rg", ["-n", pattern, ...paths], {
    cwd: DEV_ROOT,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8
  })
  if (result.status === 0) return tail(result.stdout, 120)
  if (result.status === 1) return ""
  const error = new Error(`rg failed while checking ${pattern}`)
  error.stopState = "failed"
  error.failureClass = "guard_failure"
  error.details = result.stderr || result.stdout
  throw error
}

function runGuard(name, patterns, paths) {
  console.log(`\n[guard] ${name}`)
  const findings = []
  for (const pattern of patterns) {
    const found = patternFound(pattern, paths)
    if (found) findings.push(found)
  }
  writeTrace({
    type: "check",
    check: name,
    status: findings.length === 0 ? "ok" : "failed",
    findings
  })
  assertCondition(findings.length === 0, `${name} failed:\n${findings.join("\n")}`, "failed")
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function devProcessSnapshot() {
  const pgrep = spawnSync("pgrep", ["-fl", "Hermes Dev.app|desktop-dev|vite --host 127.0.0.1 --port 5174"], {
    encoding: "utf8"
  })
  return (pgrep.stdout || "").trim()
}

function writeLaunchCheck(output, reason = "launched") {
  writeTrace({
    type: "check",
    check: "Hermes Dev launched from desktop-dev",
    status: output.includes("desktop-dev") ? "ok" : "failed",
    reason,
    process_snapshot: output
  })
}

function launchAndVerify() {
  assertCondition(fs.existsSync(LAUNCHER_APP), `Hermes Dev launcher missing: ${LAUNCHER_APP}`, "unsafe")
  const existing = devProcessSnapshot()
  if (existing.includes("desktop-dev")) {
    writeLaunchCheck(existing, "already_running")
    console.log("\n[launch] Hermes Dev is already running from desktop-dev.")
    return
  }

  run("open", [LAUNCHER_APP], { cwd: DEV_ROOT, name: "launch Hermes Dev" })
  sleep(2500)
  const output = devProcessSnapshot()
  writeLaunchCheck(output)
  assertCondition(output.includes("desktop-dev"), `Hermes Dev did not appear to launch from desktop-dev:\n${output}`, "failed")
  console.log("\n[launch] Hermes Dev is running from desktop-dev.")
}

function main() {
  ensureTraceDir()
  writeTrace({
    type: "start",
    trigger: "manual after Hermes production update",
    state: {
      dev_root: DEV_ROOT,
      desktop_root: DESKTOP_ROOT,
      official_root: OFFICIAL_ROOT,
      launcher_app: LAUNCHER_APP,
      trace_path: TRACE_PATH
    }
  })

  assertCondition(path.basename(DEV_ROOT) === "desktop-dev", `Expected dev worktree basename desktop-dev; found ${DEV_ROOT}`, "unsafe")
  assertCondition(fs.existsSync(OFFICIAL_ROOT), `Official Hermes runtime missing: ${OFFICIAL_ROOT}`, "unsafe")
  assertCondition(fs.existsSync(DESKTOP_ROOT), `Desktop root missing: ${DESKTOP_ROOT}`, "unsafe")

  ensureBranch(DEV_ROOT, "desktop-dev", "dev worktree")
  ensureBranch(OFFICIAL_ROOT, "main", "official runtime")
  cleanVerifiedTypeScriptOutputs(OFFICIAL_ROOT, "official main")
  cleanVerifiedTypeScriptOutputs(DEV_ROOT, "desktop-dev")
  ensureCleanGit(OFFICIAL_ROOT, "official runtime checkout")
  ensureCleanGit(DEV_ROOT, "desktop-dev")

  const officialBranch = git(OFFICIAL_ROOT, ["branch", "--show-current"]) || "(detached)"
  const officialHead = currentHead(OFFICIAL_ROOT)
  const beforeDevHead = currentHead(DEV_ROOT)
  writeTrace({
    type: "observe",
    official_branch: officialBranch,
    official_head: officialHead,
    dev_head_before: beforeDevHead
  })

  run("git", ["rebase", officialHead], { cwd: DEV_ROOT, name: "rebase desktop-dev onto official main" })

  const afterDevHead = currentHead(DEV_ROOT)
  const packages = changedPackageFiles(beforeDevHead, afterDevHead)
  writeTrace({
    type: "decision",
    decision: packages.length ? "install desktop dependencies" : "skip dependency install",
    package_files_changed: packages
  })
  if (packages.length) {
    run("npm", ["ci", "--workspace", "apps/desktop"], {
      cwd: DEV_ROOT,
      name: "install desktop dependencies"
    })
  } else {
    console.log("\n[deps] Package files unchanged; skipping npm install.")
  }

  runGuard("no private runtime context-pressure fields in product code", FORBIDDEN_PRODUCT_PATTERNS, [
    "apps/desktop/src",
    "apps/desktop/electron"
  ])
  runGuard("no stale dev worktree or branch names", STALE_DEV_NAME_PATTERNS, [
    "apps/desktop/src",
    "apps/desktop/electron",
    "package.json",
    "apps/desktop/package.json",
    "docs/solutions/architecture-patterns/keep-desktop-customizations-runtime-independent.md"
  ])

  run("npm", ["run", "typecheck", "--workspace", "apps/desktop"], {
    cwd: DEV_ROOT,
    name: "desktop typecheck"
  })
  run("npm", ["run", "test:ui", "--workspace", "apps/desktop", "--", ...FOCUSED_UI_TESTS], {
    cwd: DEV_ROOT,
    name: "focused desktop UI tests"
  })
  run("git", ["diff", "--check"], { cwd: DEV_ROOT, name: "diff whitespace check" })
  run("npm", ["run", "build", "--workspace", "apps/desktop"], { cwd: DEV_ROOT, name: "desktop build" })

  cleanVerifiedTypeScriptOutputs(DEV_ROOT, "desktop-dev")
  ensureCleanGit(DEV_ROOT, "desktop-dev after verification")
  launchAndVerify()

  const durationMs = Date.now() - startedAt
  writeTrace({
    type: "stop",
    stop_state: beforeDevHead === afterDevHead ? "no-op" : "complete",
    dev_head_after: afterDevHead,
    duration_ms: durationMs,
    improvement_rule:
      "If a failure repeats across traces, promote it into this script as a fixed guard or conditional step instead of relying on chat memory."
  })

  console.log(`\nDone. desktop-dev is on ${afterDevHead.slice(0, 12)}.`)
  console.log(`Trace: ${TRACE_PATH}`)
}

try {
  main()
} catch (error) {
  writeTrace({
    type: "stop",
    stop_state: error.stopState || "failed",
    failure_class: error.failureClass || classifyFailure(error.details || error.message),
    error: error.message,
    details_tail: tail(error.details || "")
  })
  console.error(`\nStopped: ${error.stopState || "failed"}`)
  console.error(error.message)
  if (error.details) console.error(tail(error.details))
  console.error(`Trace: ${TRACE_PATH}`)
  process.exit(1)
}
