import { createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';

import { getSongInfo } from '@/providers/song-info-front';

import {
  defaultRetroblurConfig,
  RETROBLUR_SCHEMES,
  type RetroblurBackgroundMode,
  type RetroblurConfig,
  type RetroblurSchemeId,
} from './types';

import type { RendererContext } from '@/types/contexts';
import type { MusicPlayer } from '@/types/music-player';

type ActiveTab =
  | 'none'
  | 'blacklist'
  | 'bookmarks'
  | 'boost'
  | 'volume'
  | 'theme';

const VOLUME_PRESETS = [100, 125, 150, 200, 300];

const volumeEngine = {
  source: null as MediaElementAudioSourceNode | null,
  context: null as AudioContext | null,
  gainNode: null as GainNode | null,
  limiterNode: null as DynamicsCompressorNode | null,
  wiredWithLimiter: null as boolean | null,
  targetPercent: 100,
  useLimiter: true,
  listenerAttached: false,

  computeGain(percent: number): number {
    const clamped = Math.max(100, Math.min(300, percent));
    if (clamped <= 100) return 1;
    // Perceptual curve: 100% -> 1.0x, 150% -> 1.75x, 200% -> 2.75x, 300% -> 5.5x
    const t = (clamped - 100) / 200;
    return 1 + t * 2.1 + t * t * 2.4;
  },

  applyParams(forceRewire = false) {
    const gain = this.computeGain(this.targetPercent);
    if (this.gainNode && this.context) {
      const now = this.context.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setTargetAtTime(gain, now, 0.03);
    }
    const needLimiter = this.useLimiter && this.targetPercent > 100;
    if (forceRewire || this.wiredWithLimiter !== needLimiter) {
      this.rewire(needLimiter);
    }
  },

  rewire(withLimiter: boolean) {
    if (!this.source || !this.context || !this.gainNode || !this.limiterNode) {
      return;
    }
    try {
      this.source.disconnect();
    } catch {}
    try {
      this.gainNode.disconnect();
    } catch {}
    try {
      this.limiterNode.disconnect();
    } catch {}

    this.source.connect(this.gainNode);
    if (withLimiter) {
      this.gainNode.connect(this.limiterNode);
      this.limiterNode.connect(this.context.destination);
    } else {
      this.gainNode.connect(this.context.destination);
    }
    this.wiredWithLimiter = withLimiter;
  },

  attach(source: MediaElementAudioSourceNode, context: AudioContext) {
    if (this.source === source && this.context === context) {
      this.applyParams();
      return;
    }
    this.source = source;
    this.context = context;
    this.gainNode = context.createGain();
    this.limiterNode = context.createDynamicsCompressor();
    this.limiterNode.threshold.value = -0.5;
    this.limiterNode.knee.value = 3;
    this.limiterNode.ratio.value = 12;
    this.limiterNode.attack.value = 0.003;
    this.limiterNode.release.value = 0.08;
    this.wiredWithLimiter = null;
    this.applyParams(true);
  },

  onAudioCanPlay(event: Event) {
    const detail = (
      event as CustomEvent<{
        audioSource?: MediaElementAudioSourceNode;
        audioContext?: AudioContext;
      }>
    ).detail;
    if (detail?.audioSource && detail?.audioContext) {
      volumeEngine.attach(detail.audioSource, detail.audioContext);
    }
  },

  start(percent: number, useLimiter: boolean) {
    this.targetPercent = percent;
    this.useLimiter = useLimiter;
    if (!this.listenerAttached) {
      document.addEventListener(
        'peard:audio-can-play',
        this.onAudioCanPlay,
        { passive: true },
      );
      this.listenerAttached = true;
    }
    this.applyParams();
  },

  update(percent: number, useLimiter: boolean, playerApi?: MusicPlayer) {
    const limiterChanged = this.useLimiter !== useLimiter;
    this.targetPercent = percent;
    this.useLimiter = useLimiter;
    if (!this.context && percent > 100 && playerApi) {
      const videoDetails = playerApi.getPlayerResponse()?.videoDetails;
      if (videoDetails && playerApi.getPlayerState() === 1) {
        playerApi.loadVideoById(
          videoDetails.videoId,
          playerApi.getCurrentTime(),
          playerApi.getUserPlaybackQualityPreference(),
        );
      }
    }
    this.applyParams(limiterChanged);
  },

  stop() {
    if (this.listenerAttached) {
      document.removeEventListener('peard:audio-can-play', this.onAudioCanPlay);
      this.listenerAttached = false;
    }
    this.targetPercent = 100;
    if (this.source && this.context) {
      try {
        this.source.disconnect();
        this.gainNode?.disconnect();
        this.limiterNode?.disconnect();
        this.source.connect(this.context.destination);
      } catch {}
    }
    this.wiredWithLimiter = null;
  },
};

export const startRetroblurVolumeBoost = (config: RetroblurConfig) => {
  volumeEngine.start(
    config.volumeBoost ?? 100,
    config.volumeBoostLimiter ?? true,
  );
};

export const stopRetroblurVolumeBoost = () => {
  volumeEngine.stop();
};

const formatTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

let toastTimer: number | undefined;
const showRetroblurToast = (message: string) => {
  let el = document.getElementById('retroblur-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'retroblur-toast';
    Object.assign(el.style, {
      position: 'fixed',
      bottom: '92px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '8px 16px',
      borderRadius: '10px',
      background: 'rgba(18, 17, 24, 0.9)',
      backdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      color: '#ffffff',
      fontSize: '13px',
      fontWeight: '500',
      zIndex: '10000',
      pointerEvents: 'none',
      boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
      transition: 'opacity 0.2s ease',
    });
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.style.opacity = '1';
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (el) el.style.opacity = '0';
  }, 2400);
};

export const applyRetroblurTheme = (config: RetroblurConfig) => {
  const scheme =
    RETROBLUR_SCHEMES[config.scheme] ?? RETROBLUR_SCHEMES.dream;
  const root = document.documentElement;
  const body = document.body;

  body.classList.add('retroblur-active');
  body.classList.remove(
    'retroblur-bg-wallpaper',
    'retroblur-bg-custom',
    'retroblur-bg-acrylic',
  );
  body.classList.add(`retroblur-bg-${config.backgroundMode}`);

  root.style.setProperty('--retroblur-accent', scheme.accent);
  root.style.setProperty('--retroblur-subtext', scheme.subtext);
  root.style.setProperty('--retroblur-main', scheme.main);
  root.style.setProperty('--retroblur-card', scheme.card);
  root.style.setProperty('--retroblur-disabled', scheme.disabled);
  root.style.setProperty('--retroblur-blur', `${config.blurIntensity || 14}px`);

  const bgUrl =
    config.backgroundMode === 'custom' && config.customWallpaper
      ? config.customWallpaper
      : scheme.wallpaper;

  if (config.backgroundMode === 'acrylic') {
    root.style.setProperty('--retroblur-bg-image', 'none');
  } else {
    root.style.setProperty('--retroblur-bg-image', `url("${bgUrl}")`);
  }
};

export const removeRetroblurTheme = () => {
  document.body.classList.remove(
    'retroblur-active',
    'retroblur-bg-wallpaper',
    'retroblur-bg-custom',
    'retroblur-bg-acrylic',
  );
  document.getElementById('retroblur-player-dock')?.remove();
  document.getElementById('retroblur-popover-root')?.remove();
  document.getElementById('retroblur-loop-overlay')?.remove();
  document.getElementById('retroblur-toast')?.remove();
};

export const mountRetroblurPlayerUi = async (
  api: MusicPlayer,
  context: RendererContext<RetroblurConfig>,
) => {
  const initialConfig = {
    ...defaultRetroblurConfig,
    ...(await context.getConfig()),
  };

  const [config, setConfigSignal] =
    createSignal<RetroblurConfig>(initialConfig);
  const [activeTab, setActiveTab] = createSignal<ActiveTab>('none');
  const [loopA, setLoopA] = createSignal<number | null>(null);
  const [loopB, setLoopB] = createSignal<number | null>(null);
  const [duration, setDuration] = createSignal<number>(0);

  let lastVideoId = '';
  let skipCount = 0;
  let lastSkipTimestamp = 0;
  let boostTriggeredForId = '';

  const saveConfig = (partial: Partial<RetroblurConfig>) => {
    const next: RetroblurConfig = { ...config(), ...partial };
    setConfigSignal(next);
    applyRetroblurTheme(next);
    volumeEngine.update(next.volumeBoost, next.volumeBoostLimiter, api);
    window.mainConfig.plugins.setOptions('retroblur', next);
  };

  applyRetroblurTheme(initialConfig);
  volumeEngine.update(
    initialConfig.volumeBoost,
    initialConfig.volumeBoostLimiter,
    api,
  );

  const getVideo = () => document.querySelector<HTMLVideoElement>('video');

  const playTrackById = (videoId: string, startSeconds = 0) => {
    const current = getSongInfo();
    const video = getVideo();
    if (current.videoId === videoId && video) {
      video.currentTime = startSeconds;
      void video.play();
      return;
    }

    const playerAny = api as unknown as {
      loadVideoById?: (
        id: string | { videoId: string; startSeconds?: number },
        start?: number,
      ) => void;
    };

    if (typeof playerAny.loadVideoById === 'function') {
      playerAny.loadVideoById({ videoId, startSeconds });
      return;
    }

    const timeParam =
      startSeconds > 0 ? `&t=${Math.floor(startSeconds)}` : '';
    window.location.href = `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}${timeParam}`;
  };

  const ensureLoopOverlay = () => {
    const progressBar = document.querySelector<HTMLElement>('#progress-bar');
    if (!progressBar) return;

    let overlay = document.getElementById('retroblur-loop-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'retroblur-loop-overlay';
      if (getComputedStyle(progressBar).position === 'static') {
        progressBar.style.position = 'relative';
      }
      progressBar.appendChild(overlay);
    }

    const a = loopA();
    const b = loopB();
    const dur = duration() || getVideo()?.duration || 0;
    if (a === null || dur <= 0) {
      overlay.innerHTML = '';
      return;
    }

    const aPct = Math.min(100, Math.max(0, (a / dur) * 100));
    if (b === null) {
      overlay.innerHTML = `<div class="retroblur-loop-marker" style="left:${aPct}%"></div>`;
    } else {
      const bPct = Math.min(100, Math.max(0, (b / dur) * 100));
      const left = Math.min(aPct, bPct);
      const width = Math.max(0.5, Math.abs(bPct - aPct));
      overlay.innerHTML = `
        <div class="retroblur-loop-range" style="left:${left}%;width:${width}%"></div>
        <div class="retroblur-loop-marker" style="left:${aPct}%"></div>
        <div class="retroblur-loop-marker" style="left:${bPct}%"></div>
      `;
    }
  };

  const handleLoopClick = () => {
    const video = getVideo();
    if (!video) return;
    const now = video.currentTime;
    const dur = video.duration || 0;
    setDuration(dur);

    const a = loopA();
    const b = loopB();

    if (a === null) {
      setLoopA(now);
      setLoopB(null);
      showRetroblurToast(`Loopy Loop: точка A (${formatTime(now)})`);
    } else if (b === null) {
      if (Math.abs(now - a) < 0.5) {
        showRetroblurToast('Точка B має відрізнятися від точки A');
        return;
      }
      const start = Math.min(a, now);
      const end = Math.max(a, now);
      setLoopA(start);
      setLoopB(end);
      video.currentTime = start;
      showRetroblurToast(
        `Loopy Loop: ${formatTime(start)} – ${formatTime(end)}`,
      );
    } else {
      setLoopA(null);
      setLoopB(null);
      showRetroblurToast('Loopy Loop: вимкнено');
    }
    ensureLoopOverlay();
  };

  const checkBlacklistAndTrackChange = () => {
    const info = getSongInfo();
    if (!info?.videoId) return;

    if (info.videoId !== lastVideoId) {
      lastVideoId = info.videoId;
      setLoopA(null);
      setLoopB(null);
      ensureLoopOverlay();
      boostTriggeredForId = '';
    }

    const cfg = config();
    const isTrackBlocked = cfg.blacklistedTracks.some(
      (t) => t.videoId === info.videoId,
    );
    const artistLower = (info.artist ?? '').trim().toLowerCase();
    const isArtistBlocked =
      artistLower.length > 0 &&
      cfg.blacklistedArtists.some((a) => a.toLowerCase() === artistLower);

    if (isTrackBlocked || isArtistBlocked) {
      const now = Date.now();
      if (now - lastSkipTimestamp > 5000) {
        skipCount = 0;
      }
      if (skipCount < 6) {
        skipCount += 1;
        lastSkipTimestamp = now;
        showRetroblurToast(
          `ЧС: пропущено "${info.title || info.videoId}"`,
        );
        window.setTimeout(() => {
          document
            .querySelector<HTMLButtonElement>('yt-icon-button.next-button')
            ?.click();
        }, 250);
      }
    }
  };

  const onTimeUpdate = () => {
    const video = getVideo();
    if (!video) return;
    const dur = video.duration || 0;
    if (dur > 0 && dur !== duration()) {
      setDuration(dur);
      ensureLoopOverlay();
    }

    const a = loopA();
    const b = loopB();
    if (a !== null && b !== null && video.currentTime >= b) {
      video.currentTime = a;
      return;
    }

    const cfg = config();
    const info = getSongInfo();
    if (
      cfg.boostAutoMix &&
      cfg.boostTracks.length > 0 &&
      dur > 15 &&
      video.currentTime >= dur - 1.1 &&
      info?.videoId &&
      boostTriggeredForId !== info.videoId
    ) {
      boostTriggeredForId = info.videoId;
      const candidates = cfg.boostTracks.filter(
        (t) => t.videoId !== info.videoId,
      );
      if (
        candidates.length > 0 &&
        Math.random() * 100 <= (cfg.boostMixChance || 25)
      ) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        showRetroblurToast(`Boost Mix: ${pick.title}`);
        playTrackById(pick.videoId, 0);
      }
    }
  };

  const videoEl = getVideo();
  videoEl?.addEventListener('timeupdate', onTimeUpdate);
  videoEl?.addEventListener('loadeddata', checkBlacklistAndTrackChange);

  const onSongInfoUpdate = () => {
    checkBlacklistAndTrackChange();
  };
  window.ipcRenderer.on('peard:update-song-info', onSongInfoUpdate);

  const toggleTab = (tab: ActiveTab) => {
    setActiveTab((prev) => (prev === tab ? 'none' : tab));
  };

  const addBookmark = () => {
    const info = getSongInfo();
    const video = getVideo();
    if (!info?.videoId || !video) {
      showRetroblurToast('Немає активного треку для закладки');
      return;
    }
    const time = Math.floor(video.currentTime);
    const nextItem = {
      id: `${info.videoId}-${Date.now()}`,
      videoId: info.videoId,
      title: info.title || 'Без назви',
      artist: info.artist || 'Невідомий виконавець',
      time,
      thumbnail: info.imageSrc || '',
      createdAt: Date.now(),
    };
    saveConfig({ bookmarks: [nextItem, ...config().bookmarks] });
    showRetroblurToast(`Збережено закладку на ${formatTime(time)}`);
  };

  const blockCurrentTrack = () => {
    const info = getSongInfo();
    if (!info?.videoId) return;
    const exists = config().blacklistedTracks.some(
      (t) => t.videoId === info.videoId,
    );
    if (!exists) {
      saveConfig({
        blacklistedTracks: [
          {
            videoId: info.videoId,
            title: info.title || info.videoId,
            artist: info.artist || '',
            addedAt: Date.now(),
          },
          ...config().blacklistedTracks,
        ],
      });
    }
    showRetroblurToast(`Трек "${info.title}" додано в ЧС`);
    document
      .querySelector<HTMLButtonElement>('yt-icon-button.next-button')
      ?.click();
  };

  const blockCurrentArtist = () => {
    const info = getSongInfo();
    const artist = (info?.artist ?? '').trim();
    if (!artist) return;
    const exists = config().blacklistedArtists.some(
      (a) => a.toLowerCase() === artist.toLowerCase(),
    );
    if (!exists) {
      saveConfig({
        blacklistedArtists: [artist, ...config().blacklistedArtists],
      });
    }
    showRetroblurToast(`Виконавця "${artist}" додано в ЧС`);
    document
      .querySelector<HTMLButtonElement>('yt-icon-button.next-button')
      ?.click();
  };

  const toggleCurrentBoost = () => {
    const info = getSongInfo();
    if (!info?.videoId) return;
    const exists = config().boostTracks.some(
      (t) => t.videoId === info.videoId,
    );
    if (exists) {
      saveConfig({
        boostTracks: config().boostTracks.filter(
          (t) => t.videoId !== info.videoId,
        ),
      });
      showRetroblurToast(`Прибрано з Boost: ${info.title}`);
    } else {
      saveConfig({
        boostTracks: [
          {
            videoId: info.videoId,
            title: info.title || info.videoId,
            artist: info.artist || '',
            thumbnail: info.imageSrc || '',
            addedAt: Date.now(),
          },
          ...config().boostTracks,
        ],
      });
      if (config().autoLikeOnBoost) {
        const likeRenderer = document.querySelector<HTMLElement>(
          '#like-button-renderer',
        );
        if (likeRenderer?.getAttribute('like-status') !== 'LIKE') {
          likeRenderer
            ?.querySelector<HTMLButtonElement>(
              'yt-button-shape button, tp-yt-paper-icon-button.like',
            )
            ?.click();
        }
      }
      showRetroblurToast(`Додано в Boost: ${info.title}`);
    }
  };

  const handleWallpaperFile = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      showRetroblurToast('Файл завеликий (макс. 3.5 МБ)');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string') {
        saveConfig({
          customWallpaper: dataUrl,
          backgroundMode: 'custom',
        });
        showRetroblurToast('Власні шпалери застосовано');
      }
    };
    reader.readAsDataURL(file);
  };

  const rightControls = document.querySelector<HTMLElement>(
    '#right-controls .right-controls-buttons',
  );
  const dockContainer = document.createElement('div');
  dockContainer.id = 'retroblur-player-dock';
  rightControls?.prepend(dockContainer);

  const popoverRoot = document.createElement('div');
  popoverRoot.id = 'retroblur-popover-root';
  document.body.appendChild(popoverRoot);

  const closePopoverOnOutsideClick = (e: MouseEvent) => {
    if (activeTab() === 'none') return;
    const path = e.composedPath();
    if (path.includes(dockContainer) || path.includes(popoverRoot)) {
      return;
    }
    setActiveTab('none');
  };
  document.addEventListener('click', closePopoverOnOutsideClick);

  const disposeDock = render(
    () => (
      <>
        <button
          type="button"
          class={`retroblur-dock-btn ${loopA() !== null ? 'is-active' : ''}`}
          title="Loopy Loop (A–B петля)"
          on:click={handleLoopClick}
        >
          <svg viewBox="0 0 24 24">
            <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
          </svg>
          <Show when={loopA() !== null}>
            <span>{loopB() !== null ? 'A–B' : 'A'}</span>
          </Show>
        </button>

        <button
          type="button"
          class={`retroblur-dock-btn ${activeTab() === 'blacklist' ? 'is-active' : ''}`}
          title="Чорний список (ЧС)"
          on:click={() => toggleTab('blacklist')}
        >
          <svg viewBox="0 0 24 24">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9A7.902 7.902 0 0 1 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A7.902 7.902 0 0 1 20 12c0 4.42-3.58 8-8 8z" />
          </svg>
        </button>

        <button
          type="button"
          class={`retroblur-dock-btn ${activeTab() === 'bookmarks' ? 'is-active' : ''}`}
          title="Букмарки (таймкоди)"
          on:click={() => toggleTab('bookmarks')}
        >
          <svg viewBox="0 0 24 24">
            <path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z" />
          </svg>
        </button>

        <button
          type="button"
          class={`retroblur-dock-btn ${activeTab() === 'boost' ? 'is-active' : ''}`}
          title="Boost (Вибране / Пріоритет)"
          on:click={() => toggleTab('boost')}
        >
          <svg viewBox="0 0 24 24">
            <path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
          </svg>
        </button>

        <button
          type="button"
          class={`retroblur-dock-btn ${activeTab() === 'volume' || config().volumeBoost > 100 ? 'is-active' : ''}`}
          title="Буст гучності (до 300%)"
          on:click={() => toggleTab('volume')}
        >
          <svg viewBox="0 0 24 24">
            <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
          </svg>
          <Show when={config().volumeBoost > 100}>
            <span>{config().volumeBoost}%</span>
          </Show>
        </button>

        <button
          type="button"
          class={`retroblur-dock-btn ${activeTab() === 'theme' ? 'is-active' : ''}`}
          title="Тема Retroblur"
          on:click={() => toggleTab('theme')}
        >
          <svg viewBox="0 0 24 24">
            <path d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
          </svg>
        </button>
      </>
    ),
    dockContainer,
  );

  const disposePopover = render(
    () => (
      <Show when={activeTab() !== 'none'}>
        <div class="retroblur-popover">
          <div class="retroblur-popover-header">
            <span>
              {activeTab() === 'blacklist' && 'Чорний список (ЧС)'}
              {activeTab() === 'bookmarks' && 'Букмарки (таймкоди)'}
              {activeTab() === 'boost' && 'Boost (Вибране)'}
              {activeTab() === 'volume' && 'Буст гучності'}
              {activeTab() === 'theme' && 'Тема Retroblur'}
            </span>
            <button
              type="button"
              class="retroblur-popover-close"
              on:click={() => setActiveTab('none')}
            >
              ✕
            </button>
          </div>

          <div class="retroblur-popover-body">
            <Show when={activeTab() === 'blacklist'}>
              <button
                type="button"
                class="retroblur-action-btn danger"
                on:click={blockCurrentTrack}
              >
                Заблокувати поточний трек
              </button>
              <button
                type="button"
                class="retroblur-action-btn secondary"
                on:click={blockCurrentArtist}
              >
                Заблокувати виконавця
              </button>

              <Show
                when={
                  config().blacklistedTracks.length > 0 ||
                  config().blacklistedArtists.length > 0
                }
                fallback={
                  <div class="retroblur-empty">Чорний список порожній</div>
                }
              >
                <div class="retroblur-list">
                  <For each={config().blacklistedArtists}>
                    {(artist) => (
                      <div class="retroblur-list-item">
                        <div class="retroblur-list-info">
                          <div class="retroblur-list-title">{artist}</div>
                          <div class="retroblur-list-sub">Виконавець</div>
                        </div>
                        <button
                          type="button"
                          class="retroblur-icon-del"
                          title="Розблокувати"
                          on:click={() =>
                            saveConfig({
                              blacklistedArtists:
                                config().blacklistedArtists.filter(
                                  (a) => a !== artist,
                                ),
                            })
                          }
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </For>
                  <For each={config().blacklistedTracks}>
                    {(track) => (
                      <div class="retroblur-list-item">
                        <div class="retroblur-list-info">
                          <div class="retroblur-list-title">{track.title}</div>
                          <div class="retroblur-list-sub">{track.artist}</div>
                        </div>
                        <button
                          type="button"
                          class="retroblur-icon-del"
                          title="Розблокувати"
                          on:click={() =>
                            saveConfig({
                              blacklistedTracks:
                                config().blacklistedTracks.filter(
                                  (t) => t.videoId !== track.videoId,
                                ),
                            })
                          }
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>

            <Show when={activeTab() === 'bookmarks'}>
              <button
                type="button"
                class="retroblur-action-btn"
                on:click={addBookmark}
              >
                + Зберегти поточний момент
              </button>
              <Show
                when={config().bookmarks.length > 0}
                fallback={
                  <div class="retroblur-empty">
                    Закладок ще немає. Збережи улюблений дроп чи момент!
                  </div>
                }
              >
                <div class="retroblur-list">
                  <For each={config().bookmarks}>
                    {(bm) => (
                      <div
                        class="retroblur-list-item"
                        on:click={() => playTrackById(bm.videoId, bm.time)}
                      >
                        <Show when={bm.thumbnail}>
                          <img
                            class="retroblur-list-thumb"
                            src={bm.thumbnail}
                            alt=""
                          />
                        </Show>
                        <div class="retroblur-list-info">
                          <div class="retroblur-list-title">{bm.title}</div>
                          <div class="retroblur-list-sub">{bm.artist}</div>
                        </div>
                        <span class="retroblur-badge">
                          {formatTime(bm.time)}
                        </span>
                        <button
                          type="button"
                          class="retroblur-icon-del"
                          title="Видалити"
                          on:click={(e) => {
                            e.stopPropagation();
                            saveConfig({
                              bookmarks: config().bookmarks.filter(
                                (item) => item.id !== bm.id,
                              ),
                            });
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>

            <Show when={activeTab() === 'boost'}>
              <button
                type="button"
                class="retroblur-action-btn"
                on:click={toggleCurrentBoost}
              >
                Додати / Прибрати поточний трек
              </button>
              <Show when={config().boostTracks.length > 0}>
                <button
                  type="button"
                  class="retroblur-action-btn secondary"
                  on:click={() => {
                    const list = config().boostTracks;
                    const pick = list[Math.floor(Math.random() * list.length)];
                    if (pick) playTrackById(pick.videoId, 0);
                  }}
                >
                  Запустити випадковий Boost
                </button>
              </Show>
              <label class="retroblur-toggle-row">
                <span>Авто-лайк у YT Music</span>
                <input
                  type="checkbox"
                  checked={config().autoLikeOnBoost}
                  onChange={(e) =>
                    saveConfig({ autoLikeOnBoost: e.currentTarget.checked })
                  }
                />
              </label>
              <label class="retroblur-toggle-row">
                <span>Авто-підмішування в чергу</span>
                <input
                  type="checkbox"
                  checked={config().boostAutoMix}
                  onChange={(e) =>
                    saveConfig({ boostAutoMix: e.currentTarget.checked })
                  }
                />
              </label>
              <Show
                when={config().boostTracks.length > 0}
                fallback={
                  <div class="retroblur-empty">Список Boost порожній</div>
                }
              >
                <div class="retroblur-list">
                  <For each={config().boostTracks}>
                    {(track) => (
                      <div
                        class="retroblur-list-item"
                        on:click={() => playTrackById(track.videoId, 0)}
                      >
                        <Show when={track.thumbnail}>
                          <img
                            class="retroblur-list-thumb"
                            src={track.thumbnail}
                            alt=""
                          />
                        </Show>
                        <div class="retroblur-list-info">
                          <div class="retroblur-list-title">{track.title}</div>
                          <div class="retroblur-list-sub">{track.artist}</div>
                        </div>
                        <button
                          type="button"
                          class="retroblur-icon-del"
                          title="Видалити"
                          on:click={(e) => {
                            e.stopPropagation();
                            saveConfig({
                              boostTracks: config().boostTracks.filter(
                                (item) => item.videoId !== track.videoId,
                              ),
                            });
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Show>

            <Show when={activeTab() === 'volume'}>
              <div class="retroblur-vol-display">
                <span style={{ 'font-size': '12px', opacity: '0.75' }}>
                  Підсилення сигналу
                </span>
                <span class="retroblur-vol-value">{config().volumeBoost}%</span>
              </div>

              <input
                type="range"
                min="100"
                max="300"
                step="5"
                class="retroblur-range-slider"
                value={config().volumeBoost}
                onInput={(e) =>
                  saveConfig({ volumeBoost: Number(e.currentTarget.value) })
                }
              />

              <div class="retroblur-preset-row">
                <For each={VOLUME_PRESETS}>
                  {(preset) => (
                    <button
                      type="button"
                      class={`retroblur-preset-btn ${config().volumeBoost === preset ? 'is-active' : ''}`}
                      on:click={() => {
                        saveConfig({ volumeBoost: preset });
                        showRetroblurToast(`Буст гучності: ${preset}%`);
                      }}
                    >
                      {preset}%
                    </button>
                  )}
                </For>
              </div>

              <label class="retroblur-toggle-row">
                <span>Захист від хрипів (Limiter)</span>
                <input
                  type="checkbox"
                  checked={config().volumeBoostLimiter}
                  onChange={(e) =>
                    saveConfig({
                      volumeBoostLimiter: e.currentTarget.checked,
                    })
                  }
                />
              </label>

              <Show when={config().volumeBoost > 100}>
                <button
                  type="button"
                  class="retroblur-action-btn secondary"
                  on:click={() => {
                    saveConfig({ volumeBoost: 100 });
                    showRetroblurToast('Буст гучності скинуто (100%)');
                  }}
                >
                  Скинути до 100%
                </button>
              </Show>
            </Show>

            <Show when={activeTab() === 'theme'}>
              <div class="retroblur-scheme-grid">
                <For each={Object.values(RETROBLUR_SCHEMES)}>
                  {(scheme) => (
                    <button
                      type="button"
                      class={`retroblur-scheme-chip ${config().scheme === scheme.id ? 'is-active' : ''}`}
                      on:click={() =>
                        saveConfig({ scheme: scheme.id as RetroblurSchemeId })
                      }
                    >
                      <span
                        class="retroblur-scheme-dot"
                        style={{
                          background: `linear-gradient(135deg, ${scheme.accent}, ${scheme.subtext})`,
                        }}
                      />
                      <span>{scheme.label}</span>
                    </button>
                  )}
                </For>
              </div>

              <div style={{ 'font-size': '12px', opacity: '0.75' }}>Режим фону</div>
              <div class="retroblur-segmented">
                {(
                  [
                    ['wallpaper', 'Retroblur'],
                    ['custom', 'Custom'],
                    ['acrylic', 'Acrylic'],
                  ] as [RetroblurBackgroundMode, string][]
                ).map(([mode, label]) => (
                  <button
                    type="button"
                    class={`retroblur-segmented-btn ${config().backgroundMode === mode ? 'is-active' : ''}`}
                    on:click={() => saveConfig({ backgroundMode: mode })}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label
                class="retroblur-action-btn secondary"
                style={{ 'box-sizing': 'border-box' }}
              >
                Завантажити власні шпалери...
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleWallpaperFile}
                />
              </label>
            </Show>
          </div>
        </div>
      </Show>
    ),
    popoverRoot,
  );

  return {
    updateConfig(newConfig: RetroblurConfig) {
      const merged = { ...defaultRetroblurConfig, ...newConfig };
      setConfigSignal(merged);
      applyRetroblurTheme(merged);
      volumeEngine.update(merged.volumeBoost, merged.volumeBoostLimiter, api);
    },
    dispose() {
      disposeDock();
      disposePopover();
      document.removeEventListener('click', closePopoverOnOutsideClick);
      videoEl?.removeEventListener('timeupdate', onTimeUpdate);
      videoEl?.removeEventListener('loadeddata', checkBlacklistAndTrackChange);
    },
  };
};
