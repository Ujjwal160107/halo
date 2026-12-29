import type { Clip } from "../shared/view";
import { spokenParts } from "./spoken-parts";

/** Shared by every topic, so what the panel says about an earlier one never fits. */
let voices = 0;

/** Reads one script at a time aloud, fetching each part only once the one before it plays. */
export class TopicVoice {
  /** The reading going on now. 0 when there is none. */
  private voice = 0;
  private parts: string[] = [];
  /** The part to fetch once the panel plays the one before it. */
  private next?: number;
  /** The text whose clip the learner is waiting for. */
  private awaited?: string;
  /** Every clip fetched or on its way, by its text. Hearing one again costs nothing. */
  private readonly clips = new Map<string, Promise<string>>();

  constructor(
    private readonly speak: (text: string, allowed: () => boolean) => Promise<string | undefined>,
    private readonly current: () => boolean,
    private readonly play: (clip: Clip) => void,
  ) {}

  /** This and `clipPlaying` say whether a clip was played, and reject when one that is still wanted could not be made. */
  read(speech: string): Promise<boolean> {
    this.stop();
    this.voice = ++voices;
    this.parts = spokenParts(speech);
    return this.say(0);
  }

  async clipPlaying(voice: number, part: number): Promise<boolean> {
    return voice === this.voice && part + 1 === this.next && this.current() && this.say(part + 1);
  }

  isReading(voice: number): boolean {
    return voice === this.voice;
  }

  stop(): void {
    this.voice = 0;
    this.next = this.awaited = undefined;
  }

  private async say(part: number): Promise<boolean> {
    const { voice, parts } = this;
    const wanted = () => this.current() && voice === this.voice;
    this.next = undefined;
    this.awaited = parts[part]!;
    try {
      const audio = await this.clip(this.awaited);
      if (!wanted()) return false;
      const more = part + 1 < parts.length;
      if (more) this.next = part + 1;
      this.play({ audio, voice, part, more });
      return true;
    } catch (error) {
      if (!wanted()) return false;
      // What is playing may finish, but nothing comes after it.
      if (part > 0) this.play({ voice, part });
      throw error;
    } finally {
      if (voice === this.voice) this.awaited = undefined;
    }
  }

  /** A request belongs to the clip, not to the reading that asked first. It may go on while any reading waits for it. */
  private clip(text: string): Promise<string> {
    const known = this.clips.get(text);
    if (known) return known;
    const clip = this.speak(text, () => this.current() && this.awaited === text).then((audio) => {
      if (!audio) throw new Error("No audio");
      return audio;
    });
    this.clips.set(text, clip);
    clip.catch(() => this.clips.delete(text));
    return clip;
  }
}
