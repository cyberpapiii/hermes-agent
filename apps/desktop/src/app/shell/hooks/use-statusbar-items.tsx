import { useStore } from '@nanostores/react'
import { useCallback, useMemo } from 'react'

import type { CommandCenterSection } from '@/app/command-center'
import { $terminalTakeover, setTerminalTakeover } from '@/app/right-sidebar/store'
import { ContextUsagePanel } from '@/app/shell/context-usage-panel'
import { ContextUsageRing } from '@/app/shell/context-usage-ring'
import { GatewayMenuPanel } from '@/app/shell/gateway-menu-panel'
import { Codicon } from '@/components/ui/codicon'
import { DiffCount } from '@/components/ui/diff-count'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { useI18n } from '@/i18n'
import { Activity, AlertCircle, Clock, Command, Hash, Loader2, Terminal, Zap, ZapFilled } from '@/lib/icons'
import type { RuntimeReadinessResult } from '@/lib/runtime-readiness'
import { LiveDuration } from '@/lib/statusbar'
import { $statusbarContextReadout } from '@/lib/session-usage'
import { cn } from '@/lib/utils'
import { setGlobalYolo, setSessionYolo } from '@/lib/yolo-session'
import { $repoStatus } from '@/store/coding-status'
import { toggleReview } from '@/store/review'
import {
  $activeSessionId,
  $busy,
  $currentUsage,
  $connection,
  $sessionStartedAt,
  $turnStartedAt,
  $yoloActive,
  setYoloActive
} from '@/store/session'
import { $subagentStatusbarCounts } from '@/store/subagents'
import { $gatewayRestarting } from '@/store/system-actions'
import {
  $backendUpdateApply,
  $backendUpdateStatus,
  $desktopVersion,
  $updateApply,
  $updateStatus,
  openUpdateOverlayFor
} from '@/store/updates'
import type { StatusResponse } from '@/types/hermes'

import { CRON_ROUTE } from '../../routes'
import type { StatusbarItem, StatusbarSelectModifiers } from '../statusbar-controls'
import { STATUSBAR_ICON_BADGE_CLASS, STATUSBAR_ICON_CLASS, STATUSBAR_ICON_ONLY_CLASS } from '../statusbar-controls'

interface StatusbarItemsOptions {
  agentsOpen: boolean
  chatOpen: boolean
  commandCenterOpen: boolean
  extraLeftItems: readonly StatusbarItem[]
  extraRightItems: readonly StatusbarItem[]
  gatewayState: string
  inferenceStatus: RuntimeReadinessResult | null
  openAgents: () => void
  openCommandCenterSection: (section: CommandCenterSection) => void
  freshDraftReady: boolean
  requestGateway: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>
  statusSnapshot: StatusResponse | null
  toggleCommandCenter: () => void
}

export function useStatusbarItems({
  agentsOpen,
  chatOpen,
  commandCenterOpen,
  extraLeftItems,
  extraRightItems,
  gatewayState,
  inferenceStatus,
  openAgents,
  openCommandCenterSection,
  freshDraftReady,
  requestGateway,
  statusSnapshot,
  toggleCommandCenter
}: StatusbarItemsOptions) {
  const { t } = useI18n()
  const copy = t.shell.statusbar
  const activeSessionId = useStore($activeSessionId)
  const terminalTakeover = useStore($terminalTakeover)
  const yoloActive = useStore($yoloActive)
  const busy = useStore($busy)
  const currentUsage = useStore($currentUsage)
  const contextReadout = useStore($statusbarContextReadout)
  const gatewayRestarting = useStore($gatewayRestarting)
  const sessionStartedAt = useStore($sessionStartedAt)
  const turnStartedAt = useStore($turnStartedAt)
  const subagentCounts = useStore($subagentStatusbarCounts)
  const updateStatus = useStore($updateStatus)
  const updateApply = useStore($updateApply)
  const backendUpdateStatus = useStore($backendUpdateStatus)
  const backendUpdateApply = useStore($backendUpdateApply)
  const desktopVersion = useStore($desktopVersion)
  const connection = useStore($connection)

  const repoStatus = useStore($repoStatus)

  const usageSynced = contextReadout.synced
  const contextUsage = contextReadout.label
  const contextPercentValue = contextReadout.percent

  // Per-session approval bypass (same scope as the TUI's Shift+Tab). On a
  // new-chat draft (no runtime session yet) we arm locally; the session-create
  // path applies it once the backend session exists.
  //
  // Shift+click flips the GLOBAL approvals.mode instead — a persistent,
  // all-sessions/CLI/TUI/cron bypass that survives restarts.
  const toggleYolo = useCallback(
    async (modifiers?: StatusbarSelectModifiers) => {
      const next = !$yoloActive.get()

      setYoloActive(next)

      if (modifiers?.shiftKey) {
        try {
          await setGlobalYolo(requestGateway, next)
        } catch {
          setYoloActive(!next)
        }

        return
      }

      const sid = $activeSessionId.get()

      if (!sid) {
        return
      }

      try {
        await setSessionYolo(requestGateway, sid, next)
      } catch {
        setYoloActive(!next)
      }
    },
    [requestGateway]
  )

  const showYoloToggle = gatewayState === 'open' && (!!activeSessionId || freshDraftReady)

  const gatewayMenuContent = useMemo(
    () => (close: () => void) => (
      <GatewayMenuPanel
        gatewayState={gatewayState}
        inferenceStatus={inferenceStatus}
        onClose={close}
        onOpenSystem={() => openCommandCenterSection('system')}
        statusSnapshot={statusSnapshot}
      />
    ),
    [gatewayState, inferenceStatus, openCommandCenterSection, statusSnapshot]
  )

  // The indicator must speak the same scope as the Spawn-tree panel it opens:
  // every session's subagents, never background system actions (gateway
  // restarts, toolset installs) which surface in their own panels.
  const subagentsRunning = subagentCounts.running
  const subagentsFailed = subagentCounts.failed

  const gatewayOpen = gatewayState === 'open'
  const gatewayConnecting = gatewayState === 'connecting'
  const inferenceReady = gatewayOpen && inferenceStatus?.ready === true
  const gatewayDegraded = gatewayOpen || gatewayConnecting

  const gatewayDetail = gatewayOpen
    ? inferenceStatus?.ready
      ? copy.gatewayReady
      : inferenceStatus
        ? copy.gatewayNeedsSetup
        : copy.gatewayChecking
    : gatewayConnecting
      ? copy.gatewayConnecting
      : copy.gatewayOffline

  const gatewayClassName = inferenceReady
    ? undefined
    : gatewayDegraded
      ? 'text-amber-600 hover:text-amber-600'
      : 'text-destructive hover:text-destructive'

  const clientVersionItem = useMemo<StatusbarItem>(() => {
    const appVersion = desktopVersion?.appVersion
    const sha = updateStatus?.currentSha?.slice(0, 7) ?? null
    const behind = updateStatus?.behind ?? 0
    const applying = updateApply.applying || updateApply.stage === 'restart'
    const remote = connection?.mode === 'remote'

    const version = appVersion ? `v${appVersion}` : (sha ?? copy.unknown)
    const base = remote ? copy.clientLabel(appVersion ?? sha ?? copy.unknown) : version
    const behindHint = !applying && behind > 0 ? ` (+${behind})` : ''

    const label = applying
      ? `${base} · ${updateApply.stage === 'restart' ? copy.restart : copy.update}`
      : `${base}${behindHint}`

    const tooltip = [
      applying ? updateApply.message || copy.updateInProgress : null,
      !applying && behind > 0 && copy.commitsBehind(behind, updateStatus?.branch ?? '...'),
      appVersion && copy.desktopVersion(appVersion),
      sha && copy.commit(sha),
      updateStatus?.branch && copy.branch(updateStatus.branch)
    ]
      .filter(Boolean)
      .join(' · ')

    return {
      className: cn(STATUSBAR_ICON_ONLY_CLASS, !applying && behind > 0 && 'text-primary hover:text-primary'),
      hidden: !appVersion && !sha,
      icon: applying ? <Loader2 className={cn(STATUSBAR_ICON_CLASS, 'animate-spin')} /> : <Hash className={STATUSBAR_ICON_CLASS} />,
      id: 'version-client',
      onSelect: () => openUpdateOverlayFor('client'),
      title: [label, tooltip].filter(Boolean).join(' · ') || undefined,
      variant: 'action'
    }
  }, [
    desktopVersion?.appVersion,
    connection?.mode,
    copy,
    updateApply.applying,
    updateApply.message,
    updateApply.stage,
    updateStatus?.behind,
    updateStatus?.branch,
    updateStatus?.currentSha
  ])

  const backendVersionItem = useMemo<StatusbarItem | null>(() => {
    if (connection?.mode !== 'remote') {
      return null
    }

    const backendVersion = statusSnapshot?.version
    const behind = backendUpdateStatus?.behind ?? 0
    const updateAvailable = backendUpdateStatus?.updateAvailable || behind > 0
    const applying = backendUpdateApply.applying || backendUpdateApply.stage === 'restart'

    const base = copy.backendLabel(backendVersion ?? copy.unknown)

    const behindHint =
      !applying && behind > 0 ? ` (+${behind})` : !applying && updateAvailable ? ` (${copy.update})` : ''

    const label = applying
      ? `${base} · ${backendUpdateApply.stage === 'restart' ? copy.restart : copy.update}`
      : `${base}${behindHint}`

    const tooltip = [
      applying ? backendUpdateApply.message || copy.updateInProgress : null,
      !applying && behind > 0 && copy.commitsBehind(behind, 'main'),
      !applying && behind <= 0 && updateAvailable && copy.update,
      backendVersion && copy.backendVersion(backendVersion)
    ]
      .filter(Boolean)
      .join(' · ')

    return {
      className: cn(STATUSBAR_ICON_ONLY_CLASS, !applying && updateAvailable && 'text-primary hover:text-primary'),
      hidden: !backendVersion,
      icon: applying ? <Loader2 className={cn(STATUSBAR_ICON_CLASS, 'animate-spin')} /> : <Hash className={STATUSBAR_ICON_CLASS} />,
      id: 'version-backend',
      onSelect: () => openUpdateOverlayFor('backend'),
      title: [label, tooltip].filter(Boolean).join(' · ') || undefined,
      variant: 'action'
    }
  }, [
    connection?.mode,
    statusSnapshot?.version,
    backendUpdateStatus?.behind,
    backendUpdateStatus?.updateAvailable,
    backendUpdateApply.applying,
    backendUpdateApply.message,
    backendUpdateApply.stage,
    copy
  ])

  // Branch + working-tree delta, relocated from the composer (Codex keeps the
  // composer clean and tucks env/git state into quiet chrome). Click opens the
  // review pane; ahead/behind ride in the tooltip.
  const gitBranchItem = useMemo<StatusbarItem>(() => {
    const coding = t.statusStack.coding
    const hasLineDelta = !!repoStatus && (repoStatus.added > 0 || repoStatus.removed > 0)
    const untrackedOnly = !!repoStatus && !hasLineDelta && repoStatus.untracked > 0

    const title = repoStatus
      ? [
          coding.title,
          repoStatus.ahead > 0 ? coding.ahead(repoStatus.ahead) : null,
          repoStatus.behind > 0 ? coding.behind(repoStatus.behind) : null,
          coding.review
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined

    return {
      detail: hasLineDelta ? (
        <DiffCount added={repoStatus.added} removed={repoStatus.removed} size="micro" />
      ) : untrackedOnly ? (
        <span className="leading-none">{coding.changed(repoStatus.untracked)}</span>
      ) : undefined,
      // Clamp long branch names so the strip never crowds out context usage.
      className: 'max-w-40 shrink min-w-0',
      hidden: !repoStatus,
      icon: <Codicon className={STATUSBAR_ICON_CLASS} name="git-branch" />,
      id: 'git-branch',
      label: repoStatus ? (repoStatus.detached ? coding.detached : repoStatus.branch || coding.noBranch) : undefined,
      onSelect: () => toggleReview(),
      title,
      variant: 'action'
    }
  }, [repoStatus, t.statusStack.coding])

  const coreLeftStatusbarItems = useMemo<readonly StatusbarItem[]>(
    () => [
      // Icon-only chrome (labels live in tooltips): every glyph uses
      // STATUSBAR_ICON_CLASS and icon-only hit targets share STATUSBAR_ICON_ONLY_CLASS.
      {
        className: cn(STATUSBAR_ICON_ONLY_CLASS, commandCenterOpen ? ' bg-accent/55 text-foreground' : ''),
        icon: <Command className={STATUSBAR_ICON_CLASS} />,
        id: 'command-center',
        onSelect: toggleCommandCenter,
        title: commandCenterOpen ? copy.closeCommandCenter : copy.openCommandCenter,
        variant: 'action'
      },
      {
        className: cn(STATUSBAR_ICON_ONLY_CLASS, gatewayRestarting ? undefined : gatewayClassName),
        icon: gatewayRestarting ? (
          <GlyphSpinner ariaLabel={copy.gatewayRestarting} className={STATUSBAR_ICON_CLASS} />
        ) : inferenceReady ? (
          <Activity className={STATUSBAR_ICON_CLASS} />
        ) : (
          <AlertCircle className={STATUSBAR_ICON_CLASS} />
        ),
        id: 'gateway-health',
        menuClassName: 'w-72',
        menuContent: gatewayMenuContent,
        title: [copy.gateway, gatewayRestarting ? copy.gatewayRestarting : gatewayDetail, inferenceStatus?.reason]
          .filter(Boolean)
          .join(' · '),
        variant: 'menu'
      },
      {
        className: cn(
          subagentsRunning === 0 && subagentsFailed === 0 && STATUSBAR_ICON_ONLY_CLASS,
          (subagentsRunning > 0 || subagentsFailed > 0) && STATUSBAR_ICON_BADGE_CLASS,
          agentsOpen && 'bg-accent/55 text-foreground',
          subagentsFailed > 0 && 'text-destructive hover:text-destructive'
        ),
        // Counts are content, not chrome — keep them visible while active.
        detail: subagentsRunning > 0 ? subagentsRunning : subagentsFailed > 0 ? subagentsFailed : undefined,
        icon:
          subagentsFailed > 0 ? (
            <AlertCircle className={STATUSBAR_ICON_CLASS} />
          ) : subagentsRunning > 0 ? (
            <Loader2 className={cn(STATUSBAR_ICON_CLASS, 'animate-spin')} />
          ) : (
            <Codicon className={STATUSBAR_ICON_CLASS} name="hubot" />
          ),
        id: 'agents',
        onSelect: openAgents,
        title:
          subagentsRunning > 0
            ? copy.subagents(subagentsRunning)
            : subagentsFailed > 0
              ? copy.failed(subagentsFailed)
              : agentsOpen
                ? copy.closeAgents
                : copy.openAgents,
        variant: 'action'
      },
      {
        className: STATUSBAR_ICON_ONLY_CLASS,
        icon: <Clock className={STATUSBAR_ICON_CLASS} />,
        id: 'cron',
        title: copy.openCron,
        to: CRON_ROUTE,
        variant: 'action'
      },
      gitBranchItem
    ],
    [
      agentsOpen,
      commandCenterOpen,
      copy,
      gatewayMenuContent,
      gatewayClassName,
      gatewayDetail,
      gatewayRestarting,
      gitBranchItem,
      inferenceReady,
      inferenceStatus?.reason,
      openAgents,
      subagentsFailed,
      subagentsRunning,
      toggleCommandCenter
    ]
  )

  const coreRightStatusbarItems = useMemo<readonly StatusbarItem[]>(
    () => [
      {
        detail: <LiveDuration since={turnStartedAt} />,
        hidden: !busy || !turnStartedAt,
        icon: <Loader2 className={cn(STATUSBAR_ICON_CLASS, 'animate-spin')} />,
        id: 'running-timer',
        title: `${copy.turnRunning} · ${copy.currentTurnElapsed}`,
        variant: 'text'
      },
      {
        hidden: !contextUsage && !activeSessionId && !sessionStartedAt,
        icon: (
          <ContextUsageRing percent={contextPercentValue} showLabel={false} size={12} strokeWidth={1.5} />
        ),
        id: 'context-usage',
        label: `${contextPercentValue}%`,
        menuAlign: 'end',
        menuClassName: 'w-auto border-(--ui-stroke-secondary) p-0',
        menuContent: () => (
          <ContextUsagePanel
            currentUsage={currentUsage}
            requestGateway={requestGateway}
            sessionId={activeSessionId}
          />
        ),
        title: [copy.openContextUsage, contextUsage].filter(Boolean).join(' · '),
        variant: 'menu'
      },
      {
        detail: <LiveDuration since={sessionStartedAt} />,
        hidden: !sessionStartedAt,
        icon: <Clock className={STATUSBAR_ICON_CLASS} />,
        id: 'session-timer',
        title: `${copy.session} · ${copy.runtimeSessionElapsed}`,
        variant: 'text'
      },
      {
        className: STATUSBAR_ICON_ONLY_CLASS,
        hidden: !showYoloToggle,
        icon: yoloActive ? (
          <ZapFilled className={cn(STATUSBAR_ICON_CLASS)} />
        ) : (
          <Zap className={cn(STATUSBAR_ICON_CLASS, 'opacity-70')} />
        ),
        id: 'yolo',
        onSelect: modifiers => void toggleYolo(modifiers),
        title: yoloActive ? copy.yoloOn : copy.yoloOff,
        variant: 'action'
      },
      {
        className: cn(STATUSBAR_ICON_ONLY_CLASS, terminalTakeover ? ' bg-accent/55 text-foreground' : ''),
        hidden: !chatOpen,
        icon: <Terminal className={STATUSBAR_ICON_CLASS} />,
        id: 'terminal',
        onSelect: () => setTerminalTakeover(!$terminalTakeover.get()),
        title: terminalTakeover ? copy.hideTerminal : copy.showTerminal,
        variant: 'action'
      },
      clientVersionItem,
      ...(backendVersionItem ? [backendVersionItem] : [])
    ],
    [
      activeSessionId,
      backendVersionItem,
      busy,
      chatOpen,
      clientVersionItem,
      contextPercentValue,
      contextUsage,
      copy,
      requestGateway,
      sessionStartedAt,
      showYoloToggle,
      terminalTakeover,
      toggleYolo,
      turnStartedAt,
      yoloActive
    ]
  )

  const leftStatusbarItems = useMemo(
    () => [...coreLeftStatusbarItems, ...extraLeftItems],
    [coreLeftStatusbarItems, extraLeftItems]
  )

  const statusbarItems = useMemo(
    () => [...extraRightItems, ...coreRightStatusbarItems],
    [coreRightStatusbarItems, extraRightItems]
  )

  return { leftStatusbarItems, statusbarItems }
}
