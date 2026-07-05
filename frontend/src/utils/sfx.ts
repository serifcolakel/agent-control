import { type AudioPlayer, createAudioPlayer, setIsAudioActiveAsync, setAudioModeAsync } from "expo-audio";

let _enabled = true;
let _audioReady = false;

async function ensureAudio() {
  if (_audioReady) return;
  try {
    await setIsAudioActiveAsync(true);
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" });
    _audioReady = true;
  } catch (e) {
    console.warn("sfx: audio init failed", e);
  }
}

export function sfxEnabled(v: boolean) {
  _enabled = v;
}

function noteToWav(freq: number, durationMs: number, type: "sine" | "square" | "triangle"): string {
  const sampleRate = 44100;
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  function writeString(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeString(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, numSamples * 2, true);

  const amplitude = 16000;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.min(1, (numSamples - i) / (sampleRate * 0.02));
    let sample = 0;
    if (type === "sine") {
      sample = Math.sin(2 * Math.PI * freq * t) * amplitude * envelope;
    } else if (type === "square") {
      sample = (Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1) * amplitude * envelope;
    } else {
      const p = 2 * Math.PI * freq * t;
      sample = (2 / Math.PI) * Math.asin(Math.sin(p)) * amplitude * envelope;
    }
    view.setInt16(44 + i * 2, Math.round(sample), true);
  }
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...new Uint8Array(buffer)))}`;
}

// Reuse a single player to avoid creation issues
let sharedPlayer: AudioPlayer | null = null;
let sharedPlayerReady = false;

async function getPlayer(): Promise<AudioPlayer | null> {
  await ensureAudio();
  if (!_enabled) return null;
  if (sharedPlayer && sharedPlayerReady) return sharedPlayer;
  try {
    sharedPlayer = createAudioPlayer({ uri: noteToWav(440, 50, "sine") });
    // Wait a brief moment for player to initialize
    await new Promise((r) => setTimeout(r, 100));
    sharedPlayer.volume = 0.5;
    sharedPlayerReady = true;
    return sharedPlayer;
  } catch (e) {
    console.warn("sfx: create player failed", e);
    return null;
  }
}

async function playNote(freq: number, type: "sine" | "square" | "triangle", delayMs: number, durationMs: number) {
  if (!_enabled) return;
  try {
    await new Promise((r) => setTimeout(r, delayMs));
    const uri = noteToWav(freq, durationMs, type);
    const player = await getPlayer();
    if (!player) return;
    player.replace({ uri });
    player.play();
  } catch (e) {
    console.warn("sfx: play failed", e);
  }
}

export const sfx = {
  taskStart() {
    playNote(293.66, "sine", 0, 180);
    playNote(369.99, "sine", 100, 180);
    playNote(440.0, "sine", 200, 220);
  },
  taskDone() {
    playNote(392.0, "sine", 0, 200);
    playNote(329.63, "sine", 120, 200);
    playNote(261.63, "triangle", 240, 320);
  },
  statusChange() {
    playNote(880, "square", 0, 60);
    playNote(660, "square", 80, 80);
  },
};
