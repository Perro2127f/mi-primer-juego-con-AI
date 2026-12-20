let context: AudioContext | undefined;

export function unlockAudio() {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => {});
}

export function playSound(kind: 'pawn' | 'wall' | 'win') {
  if (!context || context.state !== 'running') return;
  const notes = kind === 'win' ? [392, 494, 587, 784] : kind === 'wall' ? [158, 112] : [268, 420];
  notes.forEach((frequency, i) => {
    const start = context!.currentTime + i * (kind === 'win' ? 0.11 : 0.045);
    const tone = context!.createOscillator();
    const gain = context!.createGain();
    tone.type = kind === 'wall' ? 'triangle' : 'sine';
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
    tone.connect(gain).connect(context!.destination);
    tone.start(start);
    tone.stop(start + 0.16);
  });
}
