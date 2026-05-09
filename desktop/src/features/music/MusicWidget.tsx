import { useState } from 'react';
import { MusicControls } from '@/features/music/MusicControls';
import { useYouTubePlayer } from '@/features/music/useYouTubePlayer';

export function MusicWidget() {
  const [collapsed, setCollapsed] = useState(false);
  const {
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
  } = useYouTubePlayer();

  return (
    <div className="flex min-h-0 flex-col">
      <MusicControls
        collapsed={collapsed}
        currentTime={currentTime}
        duration={duration}
        mountRef={mountRef}
        onRestart={restart}
        onSeekToProgress={seekToProgress}
        onSetVolume={setPlaybackVolume}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        onTogglePlayback={togglePlayback}
        playing={playing}
        progress={progress}
        ready={ready}
        trackName={trackName}
        volume={volume}
      />
    </div>
  );
}
