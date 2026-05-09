import { playTone, primeAudioContext } from '@/lib/audio';

export const sfx = {
  prime: primeAudioContext,
  taskStart() {
    playTone({ frequency: 293.66, type: 'sine', duration: 0.18, volume: 0.14 });
    playTone({ frequency: 369.99, type: 'sine', delay: 0.1, duration: 0.18, volume: 0.12 });
    playTone({ frequency: 440, type: 'sine', delay: 0.2, duration: 0.22, volume: 0.1 });
  },
  taskDone() {
    playTone({ frequency: 392, type: 'sine', duration: 0.2, volume: 0.15 });
    playTone({ frequency: 329.63, type: 'sine', delay: 0.12, duration: 0.2, volume: 0.12 });
    playTone({ frequency: 261.63, type: 'triangle', delay: 0.24, duration: 0.32, volume: 0.1 });
  },
  statusChange() {
    playTone({ frequency: 880, type: 'square', duration: 0.06, volume: 0.06, attack: 0.005, release: 0.04 });
    playTone({ frequency: 660, type: 'square', delay: 0.08, duration: 0.08, volume: 0.04, attack: 0.005, release: 0.06 });
  },
} as const;
