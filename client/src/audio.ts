/** Sound hooks with synthesized placeholders. Swap `play` for samples when licensed audio exists. */
export type Sound = "shot" | "dry" | "reload" | "reloaded" | "hit" | "hurt";

export function createAudio() {
  let context: AudioContext | null = null;
  let noise: AudioBuffer;
  let volume = 0.3;

  // Browsers only allow audio after a user gesture.
  window.addEventListener("pointerdown", () => {
    if (context) return void context.resume();
    context = new AudioContext();
    noise = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  });

  const tone: Record<Sound, [cutoff: number, seconds: number, gain: number]> = {
    shot: [2400, 0.14, 1], dry: [5000, 0.02, 0.25], reload: [1500, 0.05, 0.4],
    reloaded: [2600, 0.06, 0.45], hit: [7000, 0.03, 0.35], hurt: [400, 0.18, 0.6],
  };

  return {
    volume: (value: number) => (volume = value),
    play(sound: Sound, distance = 0) {
      if (!context || volume <= 0) return;
      const [cutoff, seconds, level] = tone[sound];
      const now = context.currentTime;
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cutoff / (1 + distance * 0.08);
      const gain = context.createGain();
      gain.gain.setValueAtTime((volume * level) / (1 + distance * 0.2), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      source.connect(filter).connect(gain).connect(context.destination);
      source.start(now, 0, seconds);
    },
  };
}
