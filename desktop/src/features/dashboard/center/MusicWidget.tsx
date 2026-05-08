import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCw, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const VIDEO_ID = 'jfKfPfyJRdk';
const FALLBACK_TITLE = 'Lofi Hip Hop Radio - beats to relax/study to';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-yt-api="true"]');
    if (existing) {
      window.onYouTubeIframeAPIReady = () => resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.dataset.ytApi = 'true';
    window.onYouTubeIframeAPIReady = () => resolve();
    document.head.appendChild(script);
  });
}

export function MusicWidget() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(40);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      await loadYouTubeApi();
      if (cancelled || !mountRef.current || playerRef.current) return;

      playerRef.current = new window.YT.Player(mountRef.current, {
        height: '100%',
        width: '100%',
        videoId: VIDEO_ID,
        playerVars: {
          autoplay: 0,
          controls: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          fs: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            event.target.setVolume(volume);
            setReady(true);
          },
          onStateChange: (event: any) => {
            setPlaying(event.data === window.YT.PlayerState.PLAYING);
          },
        },
      });
    }

    boot().catch(() => setReady(false));

    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || typeof player.getDuration !== 'function' || typeof player.getCurrentTime !== 'function') {
        return;
      }
      const duration = player.getDuration() || 0;
      const current = player.getCurrentTime() || 0;
      setProgress(duration > 0 ? (current / duration) * 100 : 0);
    }, 500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (playerRef.current?.destroy) {
        playerRef.current.destroy();
      }
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    playerRef.current?.setVolume?.(volume);
  }, [volume]);

  const toggle = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) {
      player.pauseVideo?.();
    } else {
      player.playVideo?.();
    }
  };

  const scrub = (value: number) => {
    const player = playerRef.current;
    if (!player || typeof player.getDuration !== 'function') return;
    const duration = player.getDuration() || 0;
    player.seekTo?.((duration * value) / 100, true);
  };

  const changeVolume = (value: number) => {
    setVolume(value);
    playerRef.current?.setVolume?.(value);
  };

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Music Widget</h2>
          <div className="mt-1 text-xs text-on-surface-muted">YouTube focus mode</div>
        </div>
        <Badge tone={ready ? 'default' : 'muted'}>{ready ? (playing ? 'playing' : 'paused') : 'loading'}</Badge>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface-high">
        <div ref={mountRef} className="aspect-video w-full" />
        <div className="border-t border-border px-3 py-3">
          <div className="mb-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">Now Playing</div>
            <div className="mt-1 text-sm text-on-surface">{FALLBACK_TITLE}</div>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={progress}
            onChange={(event) => scrub(Number(event.target.value))}
            className="music-range mb-3 h-2 w-full accent-primary"
          />

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" onClick={() => playerRef.current?.seekTo?.(0, true)} aria-label="Restart">
              <RotateCw size={12} />
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => playerRef.current?.previousVideo?.()} aria-label="Previous">
              <SkipBack size={12} />
            </Button>
            <Button
              type="button"
              onClick={toggle}
              className="h-9 min-w-24"
              variant="default"
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? <Pause size={12} /> : <Play size={12} />}
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => playerRef.current?.nextVideo?.()} aria-label="Next">
              <SkipForward size={12} />
            </Button>
            <div className="ml-auto flex items-center gap-2">
              <Volume2 size={12} className="text-on-surface-muted" />
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={(event) => changeVolume(Number(event.target.value))}
                className="music-range w-28 accent-primary"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
