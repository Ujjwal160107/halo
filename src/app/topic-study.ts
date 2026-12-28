import { randomUUID } from "node:crypto";
import type { Line } from "../core/concept";
import { SarvamError } from "../sarvam/client";
import { redact } from "../core/redact";
import type { Clip, Language, TopicStudyView } from "../shared/view";
import { Dictation, type Microphone } from "./dictation";
import { failureOf, locale, type Sarvam } from "./mentor";
import { unheardNotice } from "./phrases";
import { spokenParts } from "./spoken-parts";
import { answerQuestion, topicQuiz, type Exchange, type TopicLesson } from "./topic-teacher";

export interface TopicContext extends TopicLesson {
  id: string;
  topic: string;
  language: Language;
  conversation?: string;
}

/** What may be sent and shown of a question. */
const questionIn = (text: string) => redact(text.trim().slice(0, 600));

/** Lives only for the selected explanation. The transcript and spoken script never enter view state. */
export class TopicStudy {
  readonly view: TopicStudyView = { replies: [] };
  private lines: Line[];
  /** What was said so far, in the English it was checked in. */
  private recent: Exchange[] = [];
  /** Changes whenever the voice starts or stops, so a clip that arrives late can be dropped. */
  private voice = 0;
  /** What to fetch once the panel plays the clip before it. */
  private upcoming?: { index: number; part: number };
  /** Every clip fetched so far, by line and part. Replaying costs nothing. */
  private readonly clips: string[][] = [];
  private readonly dictation: Dictation;

  constructor(
    readonly context: TopicContext,
    private client: (allowed: () => boolean) => Sarvam | undefined,
    private current: () => boolean,
    private publish: () => void,
    private play: (clip: Clip) => void,
    private auto: () => boolean,
    microphone: Microphone,
  ) {
    this.lines = [context.line];
    this.dictation = new Dictation(microphone, {
      changed: (activity) => {
        this.view.mic = activity === "idle" ? undefined : activity;
        this.publish();
      },
      transcribe: async (wav) => {
        const client = this.client(this.current);
        if (!client) throw new SarvamError("key", "No key");
        return client.transcribe(wav, locale(context.language), [context.topic]);
      },
      heard: (text) => {
        this.view.mic = undefined;
        this.view.heard = questionIn(text);
        return this.request(this.view.heard);
      },
      failed: (why) => {
        this.view.mic = undefined;
        this.view.problem = "failure" in why && why.failure !== "rejected"
          ? { kind: "question", reason: why.failure }
          : { kind: "mic", text: unheardNotice(context.language, why).text };
        this.publish();
      },
    });
  }

  async request(question?: string) {
    if (this.view.pending || this.view.mic || !this.current() || (question === undefined && this.view.quiz)) return;
    const { topic, conversation, language, explanation, quiz } = this.context;
    const client = this.client(this.current);
    const kind = question === undefined ? "quiz" : "question";
    if (question !== this.view.heard) this.view.heard = undefined;
    this.view.problem = undefined;
    this.view.pending = kind;
    this.publish();
    let speak = false;
    try {
      if (!client) { this.view.problem = { kind, reason: "key" }; return; }
      if (question === undefined) {
        const checked = await topicQuiz(client, language, topic, explanation, quiz, this.current);
        this.view.quiz = { ...checked, quizId: randomUUID() };
      } else {
        const text = questionIn(question);
        if (!text) return;
        const { line, answer } = await answerQuestion(client, language, { topic, conversation }, {
          explanation, recent: this.recent.slice(-3), question: text,
        }, this.current);
        if (!this.current()) return;
        this.view.heard = undefined;
        this.view.replies.push({ question: text, answer: line.text });
        this.recent.push({ question: text, answer });
        this.lines.push(line);
        speak = this.auto();
      }
      this.view.problem = undefined;
    } catch (error) {
      this.view.problem = { kind, reason: failureOf(error) };
    } finally {
      this.view.pending = undefined;
      if (this.current()) this.publish();
    }
    if (speak) await this.listen(this.lines.length - 1);
  }

  /** Starts asking aloud, or stops and sends what was said. */
  async toggleMic() {
    if (this.view.mic === "transcribing" || this.view.pending || !this.current()) return;
    if (!this.view.mic) this.view.problem = this.view.heard = undefined;
    return this.dictation.toggle();
  }

  /** Closes the microphone without asking anything. */
  closeMic() {
    if (!this.view.mic) return;
    this.dictation.cancel();
    this.view.mic = undefined;
    if (this.current()) this.publish();
  }

  /** Nothing may be recorded once it can no longer be sent. */
  closeStaleMic() {
    if (!this.current()) this.closeMic();
  }

  /** Ends the voice. What was not fetched yet never will be. */
  stop() {
    this.voice++;
    this.upcoming = undefined;
    if (this.view.loadingVoice !== undefined) {
      this.view.loadingVoice = undefined;
      this.publish();
    }
  }

  /** Reads a line aloud from its start: 0 for the explanation, then the replies. */
  async listen(index: number) {
    if (!Number.isInteger(index) || !this.lines[index] || !this.current() || this.view.mic || this.view.loadingVoice === index) return;
    this.stop();
    this.view.loadingVoice = index;
    this.view.problem = undefined;
    this.publish();
    await this.say(index, 0);
  }

  /** The panel started a clip, which leaves time to fetch the one after it. */
  async clipPlaying() {
    const next = this.upcoming;
    this.upcoming = undefined;
    if (next && this.current()) await this.say(next.index, next.part);
  }

  private async say(index: number, part: number) {
    const { voice } = this;
    const wanted = () => this.current() && this.voice === voice;
    const parts = spokenParts(this.lines[index]!.speech);
    const saved = (this.clips[index] ??= []);
    const follows = part > 0;
    try {
      const audio = saved[part] ?? await this.client(wanted)?.speak(parts[part]!, locale(this.context.language));
      if (audio) saved[part] = audio;
      if (!wanted()) return;
      if (!audio) throw new Error("No audio");
      const more = part + 1 < parts.length;
      if (more) this.upcoming = { index, part: part + 1 };
      this.play({ audio, follows, more });
    } catch (error) {
      if (!wanted()) return;
      this.view.problem = { kind: "voice", reason: failureOf(error) };
      // What is playing may finish, but nothing comes after it.
      if (follows) this.play({ follows });
    }
    this.view.loadingVoice = undefined;
    this.publish();
  }
}
