/**
 * Tiny Web Audio helpers for the Display blocks.
 *
 * The alerts are synthesised in the browser, so the app does not need to ship
 * any audio files and still works offline.
 */

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!audioContext) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Audio is not supported in this browser.');
    audioContext = new Ctor();
  }
  if (audioContext.state === 'suspended') {
    void audioContext.resume();
  }
  return audioContext;
}

function tone(
  context: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  type: OscillatorType,
  volume: number,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export type AlertSound = 'beep' | 'alarm' | 'success' | 'error';

/** Play one of the built-in alert sounds at 0–100 % volume. */
export function playAlertSound(kind: string, volumePercent = 70) {
  const context = getAudioContext();
  const start = context.currentTime + 0.01;
  const volume = Math.max(0.0001, Math.min(1, volumePercent / 100) * 0.35);

  switch (kind) {
    case 'alarm':
      // Two-tone siren: high / low, repeated four times.
      for (let i = 0; i < 4; i += 1) {
        tone(context, i % 2 === 0 ? 1046 : 784, start + i * 0.17, 0.15, 'square', volume);
      }
      break;
    case 'success':
      // Rising four-note chime.
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(context, frequency, start + index * 0.11, 0.18, 'sine', volume);
      });
      break;
    case 'error':
      // Low descending buzz.
      tone(context, 220, start, 0.22, 'sawtooth', volume);
      tone(context, 165, start + 0.24, 0.28, 'sawtooth', volume);
      break;
    case 'beep':
    default:
      tone(context, 880, start, 0.18, 'sine', volume);
      break;
  }
}
