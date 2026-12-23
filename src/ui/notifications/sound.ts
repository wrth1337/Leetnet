'use client';

// The notification sounds, generated with the Web Audio API in the style of the current skin.
import { useEffect } from 'react';
import { mayPlaySound } from '@/domain/notification-sound';
import type { NotificationEntry } from '@/domain/notifications';
import { resolveSkin, type SkinId } from '@/domain/skins';

type Kind = NotificationEntry['kind'];
// An invitation, a result to confirm and a mention sound like a direct message: all are meant for one person.
type Tone = Exclude<Kind, 'invitation' | 'result' | 'mention'>;

type Design = {
  wave: OscillatorType;
  volume: number;
  // Seconds: the length of one tone, the time between two starts and how it fades in and out.
  length: number;
  step: number;
  attack: number;
  release: number;
  // Hertz: two tones for a direct message, three rising ones for an announcement.
  pitches: Record<Tone, readonly number[]>;
};

const designs: Record<SkinId, Design> = {
  // Soft sine tones that swell and fade.
  'catppuccin-mocha': {
    wave: 'sine', volume: 0.15, length: 0.22, step: 0.12, attack: 0.03, release: 0.16,
    pitches: { direct: [659, 880], announcement: [523, 659, 784] },
  },
  // Short square beeps with hard edges, like a radio.
  cs16: {
    wave: 'square', volume: 0.05, length: 0.07, step: 0.11, attack: 0.004, release: 0.008,
    pitches: { direct: [1400, 1050], announcement: [900, 1200, 1600] },
  },
  // Struck bells that ring out.
  mmo: {
    wave: 'triangle', volume: 0.12, length: 0.45, step: 0.14, attack: 0.005, release: 0.4,
    pitches: { direct: [784, 1175], announcement: [392, 587, 784] },
  },
  // Low, brassy calls like a war horn.
  rts: {
    wave: 'sawtooth', volume: 0.07, length: 0.3, step: 0.2, attack: 0.04, release: 0.12,
    pitches: { direct: [220, 330], announcement: [196, 262, 392] },
  },
};

let context: AudioContext | null = null;

// Browsers let a page make sound only after an interaction with it.
function unlock() {
  context ??= new AudioContext();
  return context.state === 'running' ? Promise.resolve() : context.resume();
}

export function useSoundUnlock() {
  useEffect(() => {
    const interacted = () => void unlock().catch(() => {});
    const events = ['pointerdown', 'pointerup', 'keydown'];
    for (const name of events) window.addEventListener(name, interacted, true);
    return () => {
      for (const name of events) window.removeEventListener(name, interacted, true);
    };
  }, []);
}

function play(audio: AudioContext, kind: Kind) {
  const design = designs[resolveSkin(document.documentElement.dataset.skin)];
  design.pitches[kind === 'announcement' ? 'announcement' : 'direct'].forEach((pitch, index) => {
    const start = audio.currentTime + index * design.step;
    const end = start + design.length;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = design.wave;
    oscillator.frequency.value = pitch;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(design.volume, start + design.attack);
    gain.gain.setValueAtTime(design.volume, end - design.release);
    gain.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  });
}

// When any tab of this browser made a sound last. Without storage each tab only knows its own.
const lastPlayedKey = 'leetnet-sound-at';
let lastPlayed: number | null = null;

function readLastPlayed() {
  try {
    return Number(window.localStorage.getItem(lastPlayedKey)) || lastPlayed;
  } catch {
    return lastPlayed;
  }
}

function writeLastPlayed(at: number) {
  lastPlayed = at;
  try {
    window.localStorage.setItem(lastPlayedKey, String(at));
  } catch {
    // The memory of this tab is what is left.
  }
}

// The sound for something that arrived; silent before the first interaction and shortly after another sound.
export function playArrivalSound(kind: Kind) {
  // Not queued: what is scheduled while locked would sound later, out of nowhere.
  if (context?.state !== 'running') return;
  const now = Date.now();
  if (!mayPlaySound(readLastPlayed(), now)) return;
  writeLastPlayed(now);
  play(context, kind);
}

// "Play sound": the sound of a direct message, asked for and therefore never held back. False if it cannot play.
export async function previewSound(): Promise<boolean> {
  try {
    await unlock();
    play(context!, 'direct');
    return true;
  } catch {
    return false;
  }
}
