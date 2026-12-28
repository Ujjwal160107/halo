import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoRecorder } from "../src/app/dictation";
import { loudness, recordingSupported, startRecording, toWav } from "../src/extension/recorder";

/** Stands in for arecord, so tests never open a real microphone. */
function fakeRecorder(script: string) {
  const dir = mkdtempSync(join(tmpdir(), "halo-rec-"));
  writeFileSync(join(dir, "arecord"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(dir, "arecord"), 0o755);
  vi.stubEnv("PATH", `${dir}:/usr/bin:/bin`);
}
afterEach(() => vi.unstubAllEnvs());

describe.runIf(process.platform === "linux")("recording", () => {
  it("captures sound until it is stopped", async () => {
    fakeRecorder("head -c 32000 /dev/zero; exec sleep 30");
    let heard = false;
    const recording = await startRecording(() => (heard = true), () => {});
    await vi.waitFor(() => expect(heard).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const { wav, seconds } = await recording.stop();
    expect(seconds).toBe(1);
    expect(wav.length).toBe(32044);
  });

  it("passes on why the microphone failed", async () => {
    fakeRecorder("echo 'device busy' >&2; exit 1");
    const ended = vi.fn();
    const recording = await startRecording(() => {}, ended);
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce());
    await expect(recording.stop()).rejects.toThrow("device busy");
  });
});

it("writes a valid WAV header", () => {
  const wav = Buffer.from(toWav(Buffer.alloc(3200)));
  expect(wav.toString("latin1", 0, 16)).toBe("RIFF\xa4\x0c\0\0WAVEfmt ");
  expect([wav.readUInt32LE(24), wav.readUInt16LE(22), wav.readUInt16LE(34), wav.readUInt32LE(40)]).toEqual([16000, 1, 16, 3200]);
});

it("measures loudness", () => {
  expect(loudness(Buffer.alloc(100))).toBe(0);
  expect(loudness(Buffer.alloc(100, 0x7f))).toBe(1);
});

it("says which platforms can record", () => {
  expect(recordingSupported("linux")).toBe(true);
  expect(recordingSupported("darwin")).toBe(true);
  expect(recordingSupported("win32")).toBe(false);
  expect(recordingSupported("freebsd")).toBe(false);
  expect(recordingSupported()).toBe(recordingSupported(process.platform));
});

it.runIf(process.platform === "linux")("still asks for a recorder when a supported platform has none", async () => {
  vi.stubEnv("PATH", mkdtempSync(join(tmpdir(), "halo-rec-")));
  expect(recordingSupported()).toBe(true);
  await expect(startRecording(() => {}, () => {})).rejects.toMatchObject({ constructor: NoRecorder, help: "noRecorderLinux" });
});
