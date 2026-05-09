import { type MutableRefObject } from 'react';
import { Pause, Play, RotateCw, Volume2, ChevronDown, ChevronUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatMusicTime } from '@/features/music/youtube-player';

type MusicControlsProps = {
  collapsed: boolean;
  currentTime: number;
  duration: number;
  mountRef: MutableRefObject<HTMLDivElement | null>;
  onRestart: () => void;
  onSeekToProgress: (progress: number) => void;
  onSetVolume: (volume: number) => void;
  onToggleCollapsed: () => void;
  onTogglePlayback: () => void;
  playing: boolean;
  progress: number;
  ready: boolean;
  trackName: string;
  volume: number;
};

export function MusicControls({
  collapsed,
  currentTime,
  duration,
  mountRef,
  onRestart,
  onSeekToProgress,
  onSetVolume,
  onToggleCollapsed,
  onTogglePlayback,
  playing,
  progress,
  ready,
  trackName,
  volume,
}: MusicControlsProps) {
  return (
    <section
      className={cn(
        'relative flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-[linear-gradient(180deg,hsl(213_43%_8%_/_0.96),hsl(213_43%_8%_/_0.84))] p-4 shadow-[0_16px_48px_hsl(212_50%_2%_/_0.26)]',
        'before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:content-[""] before:bg-[linear-gradient(90deg,transparent,_hsl(187_100%_75%_/_0.35),transparent)]',
      )}
    >
      <div className="pointer-events-none absolute left-0 top-0 h-px w-px overflow-hidden opacity-0" aria-hidden>
        <div ref={mountRef} />
      </div>

      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Music Player</h2>
            <Badge tone={ready ? 'default' : 'muted'}>{ready ? (playing ? 'playing' : 'paused') : 'loading'}</Badge>
          </div>
          <div className="mt-1 truncate text-sm text-on-surface-soft">{trackName}</div>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={onToggleCollapsed} aria-label={collapsed ? 'Expand player' : 'Collapse player'}>
          {collapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
          {collapsed ? 'Expand' : 'Collapse'}
        </Button>
      </div>

      {!collapsed ? (
        <div className="min-h-0 space-y-4">
          <div className="relative overflow-hidden rounded-lg border border-border bg-[radial-gradient(ellipse_at_top,_hsl(187_100%_75%_/_0.14),_transparent_54%),linear-gradient(135deg,hsl(213_32%_13%_/_0.96),hsl(212_50%_6%_/_0.98))] px-4 py-4">
            <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent,rgba(255,255,255,0.02))]" />
            <div className="relative flex items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">Now playing</div>
                <div className="mt-1 text-sm text-on-surface">{trackName}</div>
              </div>
              <div className="text-right font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
                <div>{formatMusicTime(currentTime)} / {formatMusicTime(duration)}</div>
                <div>{Math.round(progress)}% synced</div>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
              <span>{formatMusicTime(currentTime)}</span>
              <span>{formatMusicTime(duration)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-high">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent-cyan),var(--accent-gold))] transition-[width] duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              onChange={(event) => onSeekToProgress(Number(event.target.value))}
              className="music-range mt-2 h-2 w-full accent-primary"
              aria-label="Seek track progress"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="icon" onClick={onRestart} aria-label="Restart track">
              <RotateCw size={12} />
            </Button>

            <Button
              type="button"
              onClick={onTogglePlayback}
              className="h-9 min-w-24"
              variant="default"
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? <Pause size={12} /> : <Play size={12} />}
              {playing ? 'Pause' : 'Play'}
            </Button>

            <div className="ml-auto flex min-w-[220px] items-center gap-2">
              <Volume2 size={12} className="text-on-surface-muted" />
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={(event) => onSetVolume(Number(event.target.value))}
                className="music-range h-2 w-full accent-primary"
                aria-label="Volume"
              />
              <span className="w-8 text-right font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
                {volume}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface-high/70 px-3 py-2">
          <Button type="button" variant="default" size="sm" onClick={onTogglePlayback} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={12} /> : <Play size={12} />}
            {playing ? 'Pause' : 'Play'}
          </Button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-on-surface-soft">{trackName}</div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent-cyan),var(--accent-gold))] transition-[width] duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
            {formatMusicTime(currentTime)} / {formatMusicTime(duration)}
          </div>
        </div>
      )}
    </section>
  );
}
