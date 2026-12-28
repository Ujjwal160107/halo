import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { NoRecorder, type Recording } from "../app/dictation";
import { RECORDING_LIMIT_SECONDS } from "../shared/view";

const RATE = 16_000;
const LIMIT_MS = RECORDING_LIMIT_SECONDS * 1000;

const RAW = ["-f", "s16le", "-ac", "1", "-ar", String(RATE), "-"];
const SOX = ["-q", "-d", "-t", "raw", "-r", String(RATE), "-c", "1", "-b", "16", "-e", "signed-integer", "-"];

/** Webviews cannot open the microphone, so Halo uses a recorder that is already installed. */
const RECORDERS: Partial<Record<NodeJS.Platform, { command: string; args: string[] }[]>> = {
  linux: [
    { command: "arecord", args: ["-q", "-t", "raw", "-f", "S16_LE", "-r", String(RATE), "-c", "1", "-"] },
    { command: "ffmpeg", args: ["-v", "error", "-f", "pulse", "-i", "default", ...RAW] },
  ],
  darwin: [
    { command: "sox", args: SOX },
    { command: "ffmpeg", args: ["-v", "error", "-f", "avfoundation", "-i", ":0", ...RAW] },
  ],
};

// True even when no recorder is installed: startRecording then says which one to install.
export function recordingSupported(platform: NodeJS.Platform = process.platform): boolean {
  return (RECORDERS[platform]?.length ?? 0) > 0;
}

export async function startRecording(onLevel: (level: number) => void, onEnd: () => void): Promise<Recording> {
  for (const { command, args } of RECORDERS[process.platform] ?? []) {
    const child = await tryStart(command, args);
    if (child) return capture(child, onLevel, onEnd);
  }
  throw new NoRecorder(process.platform === "linux" ? "noRecorderLinux" : process.platform === "darwin" ? "noRecorderMac" : "noRecorderWindows");
}

function tryStart(command: string, args: string[]): Promise<ChildProcessWithoutNullStreams | undefined> {
  return new Promise((resolve) => {
    const child = spawn(command, args);
    child.once("error", () => resolve(undefined));
    child.once("spawn", () => resolve(child));
  });
}

function capture(child: ChildProcessWithoutNullStreams, onLevel: (level: number) => void, onEnd: () => void): Recording {
  const chunks: Buffer[] = [];
  let problem = "";
  let stopping = false;
  let limit = setTimeout(onEnd, LIMIT_MS);
  // The learner's time starts with the first sound, not while macOS asks for permission.
  child.stdout.once("data", () => {
    clearTimeout(limit);
    if (!stopping) limit = setTimeout(onEnd, LIMIT_MS);
  });
  child.stdout.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
    onLevel(loudness(chunk));
  });
  child.stderr.on("data", (text: Buffer) => (problem = (problem + text).slice(0, 300)));
  child.on("error", (error) => (problem = error.message));
  const closed = new Promise<void>((resolve) =>
    child.once("close", () => {
      resolve();
      // It gave up by itself, for example because no microphone is connected.
      if (!stopping) onEnd();
    }),
  );
  return {
    async stop() {
      stopping = true;
      clearTimeout(limit);
      child.kill("SIGTERM");
      const force = setTimeout(() => child.kill("SIGKILL"), 1500);
      await closed;
      clearTimeout(force);
      const pcm = Buffer.concat(chunks);
      if (pcm.length === 0) throw new Error(problem || "The microphone sent no sound");
      return { wav: toWav(pcm), seconds: pcm.length / (RATE * 2) };
    },
  };
}

/** 0 to 1, on a curve that makes normal speech fill the meter. */
export function loudness(pcm: Buffer): number {
  const samples = Math.floor(pcm.length / 2);
  if (samples === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples; i++) sum += (pcm.readInt16LE(i * 2) / 32768) ** 2;
  return Math.min(1, Math.sqrt(Math.sqrt(sum / samples)) * 1.6);
}

export function toWav(pcm: Buffer): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return new Uint8Array(Buffer.concat([header, pcm]));
}
