/** Loads a recorded clip as the base64 WAV the sidebar plays. The files are MP3 so the page stays light. */
const clips = new Map<string, Promise<string>>();

export function loadClip(name: string): Promise<string> {
  const known = clips.get(name);
  if (known) return known;
  const clip = fetchClip(name);
  clips.set(name, clip);
  clip.catch(() => clips.delete(name));
  return clip;
}

const RATE = 22_050;

async function fetchClip(name: string): Promise<string> {
  const response = await fetch(`voice/${name}.mp3`);
  if (!response.ok) throw new Error(`No recording: ${name}`);
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await response.arrayBuffer());
  return base64(wav(sound.getChannelData(0)));
}

/** 16-bit mono. */
function wav(samples: Float32Array): Blob {
  const header = new DataView(new ArrayBuffer(44));
  const bytes = samples.length * 2;
  const text = (at: number, value: string) => [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  header.setUint32(4, 36 + bytes, true);
  text(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, RATE, true);
  header.setUint32(28, RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  text(36, "data");
  header.setUint32(40, bytes, true);
  const pcm = Int16Array.from(samples, (sample) => Math.max(-1, Math.min(1, sample)) * 0x7fff);
  return new Blob([header, pcm]);
}

const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(",")[1]!);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
