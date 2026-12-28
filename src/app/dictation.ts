import type { Activity, SarvamFailure } from "../shared/view";
import { failureOf } from "./mentor";

export interface Recording {
  stop(): Promise<{ wav: Uint8Array; seconds: number }>;
}

/** The microphone. The VS Code side implements this. */
export interface Microphone {
  /** Rejects with `NoRecorder` when the learner has to install something first. */
  record(onLevel: (level: number) => void, onEnd: () => void): Promise<Recording>;
  level(level: number): void;
}

/** Nothing on this computer can record. */
export class NoRecorder extends Error {
  constructor(readonly help: "noRecorderLinux" | "noRecorderMac" | "noRecorderWindows") {
    super(help);
  }
}

/** Why there are no words: Sarvam failed, or the notice that explains it. */
export type Unheard = { failure: SarvamFailure } | { notice: "heardNothing" | "micFailed" | NoRecorder["help"]; detail?: string };

/** Shorter than this is a slip, not a sentence. */
const SHORTEST_SECONDS = 0.4;

interface Listener {
  /** Never called for `cancel`: whoever cancels already knows. */
  changed(activity: Extract<Activity, "idle" | "listening" | "transcribing">): void;
  transcribe(wav: Uint8Array): Promise<string>;
  /** Called in place of `changed("idle")`, so what comes next follows at once. */
  heard(text: string, seconds: number): Promise<void>;
  failed(why: Unheard): void;
}

/** Turns one press to start and one to stop into words. */
export class Dictation {
  private listening = false;
  private recording?: Recording;
  /** Changes whenever a recording is no longer wanted, so what arrives late can be dropped. */
  private take = 0;

  constructor(private readonly microphone: Microphone, private readonly listener: Listener) {}

  async toggle(): Promise<void> {
    if (this.recording) return this.finish();
    if (this.listening) {
      // Still opening. It closes as soon as it is ready.
      this.cancel();
      return this.listener.changed("idle");
    }
    this.cancel();
    const { take } = this;
    this.listening = true;
    this.listener.changed("listening");
    try {
      const recording = await this.microphone.record(
        (level) => { if (take === this.take) this.microphone.level(level); },
        () => { if (take === this.take) void this.finish(); },
      );
      if (take !== this.take) return discard(recording);
      this.recording = recording;
    } catch (error) {
      if (take === this.take) this.fail(error instanceof NoRecorder ? { notice: error.help } : micFailed(error));
    }
  }

  /** Closes the microphone and drops what it heard. */
  cancel(): void {
    this.take++;
    this.listening = false;
    if (this.recording) discard(this.recording);
    this.recording = undefined;
  }

  private async finish(): Promise<void> {
    const { recording, take } = this;
    if (!recording) return;
    this.recording = undefined;
    this.listening = false;
    this.listener.changed("transcribing");
    const sound = await recording.stop().catch(micFailed);
    if (take !== this.take) return;
    if ("notice" in sound) return this.fail(sound);
    let text = "";
    try {
      if (sound.seconds >= SHORTEST_SECONDS) text = await this.listener.transcribe(sound.wav);
    } catch (error) {
      if (take === this.take) this.fail({ failure: failureOf(error) });
      return;
    }
    if (take !== this.take) return;
    if (!text) return this.fail({ notice: "heardNothing" });
    return this.listener.heard(text, sound.seconds);
  }

  private fail(why: Unheard): void {
    this.cancel();
    this.listener.failed(why);
  }
}

const micFailed = (error: unknown) => ({ notice: "micFailed" as const, detail: (error as Error).message.trim() });

/** Closes a microphone nobody is waiting for. What it heard, and any failure, no longer matter. */
function discard(recording: Recording): void {
  void recording.stop().catch(() => undefined);
}
