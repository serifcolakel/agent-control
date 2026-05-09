type ToneConfig = {
  frequency: number;
  type: OscillatorType;
  delay?: number;
  duration?: number;
  volume?: number;
  attack?: number;
  release?: number;
};

let audioContext: AudioContext | null = null;

function getAudioContext() {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!audioContext) {
    audioContext = new window.AudioContext();
  }

  return audioContext;
}

export async function primeAudioContext() {
  const context = getAudioContext();
  if (!context) {
    return false;
  }

  if (context.state === 'suspended') {
    try {
      await context.resume();
    } catch {
      return false;
    }
  }

  return context.state === 'running';
}

export function playTone({
  frequency,
  type,
  delay = 0,
  duration = 0.18,
  volume = 0.14,
  attack = 0.01,
  release = 0.12,
}: ToneConfig) {
  const context = getAudioContext();
  if (!context) {
    return;
  }

  void primeAudioContext();

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.connect(gain);
  gain.connect(context.destination);

  oscillator.type = type;
  oscillator.frequency.value = frequency;

  const startAt = context.currentTime + delay;
  const endAt = startAt + duration;
  const releaseAt = Math.max(startAt + attack, endAt - release);

  gain.gain.setValueAtTime(0.001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, releaseAt);

  oscillator.start(startAt);
  oscillator.stop(endAt);
  oscillator.onended = () => {
    oscillator.disconnect();
    gain.disconnect();
  };
}
