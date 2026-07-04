#!/usr/bin/env node
/**
 * Hermes Desktop startup/load measurement harness for /ce-optimize.
 *
 * Emits a single JSON object to stdout with gate metrics, bundle diagnostics,
 * and (when CDP is available) renderer reload timings from window.__HERMES_STARTUP__.
 *
 * Usage:
 *   node scripts/measure-startup.mjs --mode dev --json
 *   node scripts/measure-startup.mjs --mode attach --json --skip-build
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DESKTOP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const args = {}

for (let index = 0; index < argv.length; index += 1) {
  const token = argv[index]

  if (!token.startsWith('--')) {
    continue
  }

  const equalsMatch = token.match(/^--([^=]+)=(.*)$/)

  if (equalsMatch) {
    args[equalsMatch[1]] = equalsMatch[2]
    continue
  }

  const key = token.slice(2)
  const next = argv[index + 1]

  if (next && !next.startsWith('--')) {
    args[key] = next
    index += 1
  } else {
    args[key] = true
  }
}

const MODE = String(args.mode ?? 'dev')
const JSON_OUT = Boolean(args.json)
const SKIP_GATES = Boolean(args['skip-gates'])
const SKIP_BUILD = Boolean(args['skip-build'])
const DEV_PORT = Number(process.env.HERMES_DESKTOP_DEV_PORT ?? args.port ?? 5174)
const CDP_PORT = Number(process.env.HERMES_DESKTOP_CDP_PORT ?? args['cdp-port'] ?? 9222)
const RELOAD_TIMEOUT_MS = Number(args.timeout ?? 120_000)
const OVERLAY_TIMEOUT_MS = Number(args['overlay-timeout'] ?? 15_000)

function log(...parts) {
  if (!JSON_OUT) {
    console.log('[measure-startup]', ...parts)
  }
}

function runStep(label, command, commandArgs, options = {}) {
  log(label)
  const started = Date.now()
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd ?? DESKTOP_ROOT,
    env: options.env ?? process.env,
    encoding: 'utf8',
    shell: process.platform === 'win32'
  })
  const elapsedMs = Date.now() - started

  return {
    elapsedMs,
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? ''
  }
}

async function fetchJson(url) {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`${url} -> ${response.status}`)
  }

  return response.json()
}

async function pickRendererTarget(port = CDP_PORT) {
  const list = await fetchJson(`http://127.0.0.1:${port}/json/list`)

  return list.find(entry => entry.type === 'page' && String(entry.url).startsWith('http'))
}

function connectCdp(webSocketDebuggerUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(webSocketDebuggerUrl)
    let id = 0
    const pending = new Map()

    ws.addEventListener('open', () => {
      resolve({
        close() {
          ws.close()
        },
        send(method, params = {}) {
          const messageId = ++id
          ws.send(JSON.stringify({ id: messageId, method, params }))

          return new Promise((res, rej) => pending.set(messageId, { res, rej }))
        }
      })
    })
    ws.addEventListener('error', reject)
    ws.addEventListener('message', event => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString('utf8'))

      if (message.id == null) {
        return
      }

      const pendingMessage = pending.get(message.id)

      if (!pendingMessage) {
        return
      }

      pending.delete(message.id)

      if (message.error) {
        pendingMessage.rej(new Error(message.error.message))

        return
      }

      pendingMessage.res(message.result)
    })
  })
}

async function evalInPage(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    awaitPromise: true,
    expression,
    returnByValue: true
  })

  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || result.exceptionDetails.exception?.description || 'evaluate failed')
  }

  return result.result.value
}

async function waitFor(condition, timeoutMs, intervalMs = 100) {
  const started = Date.now()

  while (Date.now() - started < timeoutMs) {
    if (await condition()) {
      return Date.now() - started
    }

    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }

  throw new Error(`timed out after ${timeoutMs}ms`)
}

async function readStartupMarks(cdp) {
  return evalInPage(
    cdp,
    `(() => {
      const metrics = window.__HERMES_STARTUP__
      if (!metrics) return null
      const marks = Object.fromEntries(
        Object.entries(metrics.marks).map(([name, value]) => [name, Math.round(value)])
      )
      return { startedAt: metrics.startedAt, marks }
    })()`
  )
}

async function measureRuntimeReload() {
  let target

  try {
    target = await pickRendererTarget()
  } catch (error) {
    return {
      boot_probe_success: 0,
      composer_present: 0,
      composer_ready_ms: null,
      gateway_open_ms: null,
      settings_overlay_ms: null,
      time_to_interactive_ms: null,
      runtime_error: `cdp_unavailable: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  if (!target) {
    return {
      boot_probe_success: 0,
      composer_present: 0,
      composer_ready_ms: null,
      gateway_open_ms: null,
      settings_overlay_ms: null,
      time_to_interactive_ms: null,
      runtime_error: 'cdp_unavailable: no renderer page target'
    }
  }

  const cdp = await connectCdp(target.webSocketDebuggerUrl)

  try {
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Page.reload', { ignoreCache: true })

    await waitFor(async () => {
      const marks = await readStartupMarks(cdp)

      return Boolean(marks?.marks?.composer_ready)
    }, RELOAD_TIMEOUT_MS)

    await waitFor(async () => {
      const marks = await readStartupMarks(cdp)

      return Boolean(marks?.marks?.gateway_open)
    }, 90_000).catch(() => null)

    const marks = await readStartupMarks(cdp)
    const composerReadyMs = marks?.marks?.composer_ready ?? null
    const gatewayOpenMs = marks?.marks?.gateway_open ?? null
    const composerPresent = composerReadyMs != null ? 1 : 0
    const timeToInteractiveMs =
      composerReadyMs == null
        ? null
        : Math.max(composerReadyMs, gatewayOpenMs ?? composerReadyMs)

    await evalInPage(cdp, `(() => { window.location.hash = '#/settings'; window.dispatchEvent(new HashChangeEvent('hashchange')) })()`)

    const settingsOverlayMs = await waitFor(async () => {
      return evalInPage(
        cdp,
        `!!document.querySelector('[data-slot="overlay-view-panel"]')`
      )
    }, OVERLAY_TIMEOUT_MS).catch(() => null)

    return {
      boot_probe_success: composerPresent,
      composer_present: composerPresent,
      composer_ready_ms: composerReadyMs,
      gateway_open_ms: gatewayOpenMs,
      settings_overlay_ms: settingsOverlayMs,
      time_to_interactive_ms: timeToInteractiveMs,
      runtime_error: null
    }
  } finally {
    cdp.close()
  }
}

function measureBuild() {
  const build = runStep('vite build', 'npm', ['run', 'build'])
  const distAssets = path.join(DESKTOP_ROOT, 'dist', 'assets')
  let mainJsKb = null

  if (fs.existsSync(distAssets)) {
    const jsFiles = fs
      .readdirSync(distAssets)
      .filter(name => name.endsWith('.js'))
      .map(name => fs.statSync(path.join(distAssets, name)).size)

    if (jsFiles.length > 0) {
      mainJsKb = Math.round(Math.max(...jsFiles) / 1024)
    }
  }

  return {
    build_passed: build.ok ? 1 : 0,
    main_js_kb: mainJsKb,
    vite_build_seconds: Math.round(build.elapsedMs / 10) / 100
  }
}

async function main() {
  const output = {
    boot_probe_success: 0,
    composer_present: 0,
    composer_ready_ms: null,
    gateway_open_ms: null,
    main_js_kb: null,
    mode: MODE,
    settings_overlay_ms: null,
    time_to_interactive_ms: null,
    typecheck_pass: 1,
    ui_tests_pass: 1,
    vite_build_seconds: null
  }

  if (!SKIP_GATES) {
    const typecheck = runStep('typecheck', 'npm', ['run', 'typecheck'])
    output.typecheck_pass = typecheck.ok ? 1 : 0

    const uiTests = runStep('ui tests', 'npm', ['run', 'test:ui'])
    output.ui_tests_pass = uiTests.ok ? 1 : 0

    if (!typecheck.ok || !uiTests.ok) {
      if (JSON_OUT) {
        console.log(JSON.stringify(output))
      } else {
        console.error('Gate failure — fix typecheck/tests before measuring startup')
        process.exit(1)
      }

      return
    }
  }

  if (!SKIP_BUILD) {
    const buildMetrics = measureBuild()
    output.main_js_kb = buildMetrics.main_js_kb
    output.vite_build_seconds = buildMetrics.vite_build_seconds

    if (!buildMetrics.build_passed) {
      output.boot_probe_success = 0
      output.composer_present = 0

      if (JSON_OUT) {
        console.log(JSON.stringify(output))
      } else {
        process.exit(1)
      }

      return
    }
  }

  if (MODE === 'attach' || MODE === 'dev') {
    const runtime = await measureRuntimeReload()
    Object.assign(output, runtime)
  }

  if (JSON_OUT) {
    console.log(JSON.stringify(output))
  } else {
    console.log(JSON.stringify(output, null, 2))
  }

  if (output.boot_probe_success !== 1 || output.time_to_interactive_ms == null) {
    process.exit(2)
  }
}

main().catch(error => {
  const payload = {
    boot_probe_success: 0,
    composer_present: 0,
    runtime_error: error instanceof Error ? error.message : String(error),
    time_to_interactive_ms: null,
    typecheck_pass: 0,
    ui_tests_pass: 0
  }

  if (JSON_OUT) {
    console.log(JSON.stringify(payload))
  } else {
    console.error(error)
  }

  process.exit(1)
})
