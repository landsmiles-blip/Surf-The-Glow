import './style.css';
import { CushionAudioEngine, runOfflineAudioStormTest } from './audio/engine.ts';
import { RiftlineController, type HudElements } from './game/controller.ts';
import { migrateSave, PlatformBridgeAdapter } from './platform/bridge.ts';

declare global {
  interface Window {
    __SURF_THE_GLOW__?: {
      controller: RiftlineController;
      bridge: PlatformBridgeAdapter;
      audio: CushionAudioEngine;
      runOfflineAudioStormTest: typeof runOfflineAudioStormTest;
      migrateSave: typeof migrateSave;
    };
    /** Legacy harness alias preserved for H4′/H5′ backwards compatibility */
    __RIFTLINE__?: Window['__SURF_THE_GLOW__'];
  }
}

function getHud(): HudElements {
  const byId = <T extends HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing required DOM node #${id}`);
    return el as T;
  };
  return {
    canvas: byId<HTMLCanvasElement>('game-canvas'),
    dialogRealmBadge: byId<HTMLElement>('dialog-realm-badge'),
    shardCount: byId<HTMLElement>('hud-shards'),
    shopBtn: byId<HTMLButtonElement>('btn-shop'),
    muteBtn: byId<HTMLButtonElement>('btn-mute'),
    pauseBtn: byId<HTMLButtonElement>('btn-pause'),
    failCard: byId<HTMLElement>('overlay-fail'),
    failTitleSub: byId<HTMLElement>('fail-title-sub'),
    failTitleMain: byId<HTMLElement>('fail-title-main'),
    failNewRecord: byId<HTMLElement>('fail-new-record'),
    failPb: byId<HTMLElement>('fail-pb'),
    failWisps: byId<HTMLElement>('fail-wisps'),
    failJourneyFill: byId<HTMLElement>('fail-journey-fill'),
    failJourneyCrown: byId<HTMLElement>('fail-journey-crown'),
    failEmblemFrom: byId<HTMLElement>('fail-emblem-from'),
    failEmblemTo: byId<HTMLElement>('fail-emblem-to'),
    completeCard: byId<HTMLElement>('overlay-complete'),
    completeTitle: byId<HTMLElement>('complete-title'),
    completeStars: byId<HTMLElement>('complete-stars'),
    completeShards: byId<HTMLElement>('complete-shards'),
    completeWisps: byId<HTMLElement>('complete-wisps'),
    completeNextSkin: byId<HTMLElement>('complete-next-skin'),
    completeNextSkinFill: byId<HTMLElement>('complete-next-skin-fill'),
    completeNextSkinLabel: byId<HTMLElement>('complete-next-skin-label'),
    rewardedPanel: byId<HTMLElement>('rewarded-panel'),
    multNeedle: byId<HTMLElement>('mult-needle'),
    claimMultBtn: byId<HTMLButtonElement>('btn-claim-mult'),
    completeNextBtn: byId<HTMLButtonElement>('btn-next-dim'),
    completeReplayBtn: byId<HTMLButtonElement>('btn-replay-dim'),
    pauseDialog: byId<HTMLDialogElement>('pause-dialog'),
    tabSkins: byId<HTMLButtonElement>('tab-skins'),
    tabRealms: byId<HTMLButtonElement>('tab-realms'),
    panelSkins: byId<HTMLElement>('panel-skins'),
    panelRealms: byId<HTMLElement>('panel-realms'),
    resumeBtn: byId<HTMLButtonElement>('btn-resume'),
    shopWallet: byId<HTMLElement>('shop-wallet'),
    skinShopList: byId<HTMLElement>('skin-shop-list'),
    realmList: byId<HTMLElement>('realm-list'),
    infiniteLoopBtn: byId<HTMLButtonElement>('btn-infinite-loop'),
    qaUnlockBtn: byId<HTMLButtonElement>('btn-qa-unlock'),
    handToggleBtn: byId<HTMLButtonElement>('btn-hand-toggle'),
    exportTelemetryBtn: byId<HTMLButtonElement>('btn-export-telemetry'),
  };
}

/**
 * Exact 7-Step Playgama Boot Sequence (C4 — Source 07):
 * 1. Splash painted (static HTML splash already visible before JS finishes)
 * 2. await bridge.initialize()  (Bridge fires firstFrameReady internally)
 * 3. Read initial bridge.platform.isAudioEnabled
 * 4. await storage.load()       (sets saveLoaded = true, migrates v1/v2->v3)
 * 5. Build world & audio engine
 * 6. Render first playable frame
 * 7. bridge.platform.sendMessage('game_ready')
 */
async function boot(): Promise<void> {
  const bridge = new PlatformBridgeAdapter();
  const splash = document.getElementById('splash');

  // Step 1: Ensure splash is painted before initializing Bridge
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  bridge.recordBootStep('1:splash_painted');

  // Steps 2 & 3: Initialize Playgama Bridge & read initial audio state
  await bridge.initialize();

  // Step 4: Load & migrate save BEFORE any save() is allowed
  await bridge.loadSave();

  // Step 5: Build world & Cushion Acoustic Engine
  const audio = new CushionAudioEngine(bridge.isAudioEnabled);
  const telemetryEnabled = import.meta.env.VITE_DISABLE_TELEMETRY !== 'true';
  const controller = new RiftlineController(bridge, audio, getHud(), telemetryEnabled);
  bridge.recordBootStep('5:world_built');

  // Expose strictly local QA/harness inspection hooks (zero network traffic)
  const qaHandle = {
    controller,
    bridge,
    audio,
    runOfflineAudioStormTest,
    migrateSave,
  };
  window.__SURF_THE_GLOW__ = qaHandle;
  window.__RIFTLINE__ = qaHandle;

  // Step 6: Render first playable frame
  controller.start();
  if (splash) {
    splash.hidden = true;
  }

  // Step 7: Notify Playgama Bridge ONLY after first interactive frame is on screen
  bridge.signalGameReady();
}

void boot();
