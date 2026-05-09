import { useEffect, useRef, useState } from 'react';
import {
  YOUTUBE_FALLBACK_TITLE,
  YOUTUBE_VIDEO_ID,
  loadYouTubeIframeApi,
  type YouTubePlayerInstance,
} from '@/features/music/youtube-player';

const INITIAL_VOLUME = 40;

function readSnapshot(player: YouTubePlayerInstance | null) {
  if (!player) {
    return {
      currentTime: 0,
      duration: 0,
      progress: 0,
      trackName: YOUTUBE_FALLBACK_TITLE,
    };
  }

  const duration = player.getDuration?.() ?? 0;
  const currentTime = player.getCurrentTime?.() ?? 0;
  const trackName = player.getVideoData?.().title?.trim() || YOUTUBE_FALLBACK_TITLE;

  return {
    currentTime,
    duration,
    progress: duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0,
    trackName,
  };
}

export function useYouTubePlayer() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const volumeRef = useRef(INITIAL_VOLUME);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(INITIAL_VOLUME);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);
  const [trackName, setTrackName] = useState(YOUTUBE_FALLBACK_TITLE);

  useEffect(() => {
    let mounted = true;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      const snapshot = readSnapshot(player);
      setCurrentTime(snapshot.currentTime);
      setDuration(snapshot.duration);
      setProgress(snapshot.progress);
      setTrackName(snapshot.trackName);
    }, 500);

    async function boot() {
      await loadYouTubeIframeApi();
      if (!mounted || !mountRef.current || playerRef.current || !window.YT?.Player) {
        return;
      }

      playerRef.current = new window.YT.Player(mountRef.current, {
        height: '100%',
        width: '100%',
        videoId: YOUTUBE_VIDEO_ID,
        playerVars: {
          autoplay: 0,
          controls: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          fs: 0,
          iv_load_policy: 3,
          disablekb: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            event.target.setVolume(volumeRef.current);
            const snapshot = readSnapshot(event.target);
            setReady(true);
            setTrackName(snapshot.trackName);
            setCurrentTime(snapshot.currentTime);
            setDuration(snapshot.duration);
            setProgress(snapshot.progress);
          },
          onStateChange: (event) => {
            setPlaying(event.data === window.YT?.PlayerState.PLAYING);
          },
        },
      });
    }

    boot().catch(() => setReady(false));

    return () => {
      mounted = false;
      window.clearInterval(timer);
      if (playerRef.current?.destroy) {
        playerRef.current.destroy();
      }
      playerRef.current = null;
      setReady(false);
      setPlaying(false);
    };
  }, []);

  useEffect(() => {
    volumeRef.current = volume;
    playerRef.current?.setVolume?.(volume);
  }, [volume]);

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) {
      player.pauseVideo?.();
      return;
    }
    player.playVideo?.();
  };

  const restart = () => {
    playerRef.current?.seekTo?.(0, true);
  };

  const seekToProgress = (nextProgress: number) => {
    const player = playerRef.current;
    if (!player) return;

    const nextDuration = player.getDuration?.() ?? 0;
    if (nextDuration <= 0) return;

    player.seekTo?.((nextDuration * nextProgress) / 100, true);
  };

  const setPlaybackVolume = (nextVolume: number) => {
    setVolume(nextVolume);
    playerRef.current?.setVolume?.(nextVolume);
  };

  return {
    currentTime,
    duration,
    mountRef,
    playing,
    progress,
    ready,
    restart,
    seekToProgress,
    setPlaybackVolume,
    togglePlayback,
    trackName,
    volume,
  };
}
