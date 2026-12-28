import { randomUUID } from "node:crypto";
import type { Line } from "../core/concept";
import { SarvamError } from "../sarvam/client";
import { redact } from "../core/redact";
import type { Clip, Language, TopicStudyView } from "../shared/view";
import { Dictation, type Microphone } from "./dictation";
import { failureOf, locale, type Sarvam } from "./mentor";
import { unheardNotice } from "./phrases";
import { answerQuestion, topicQuiz, type Exchange, type TopicLesson } from "./topic-teacher";
import { TopicVoice } from "./topic-voice";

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
  private readonly voice: TopicVoice;
  private readonly dictation: Dictation;

  constructor(
    readonly context: TopicContext,
    private client: (allowed: () => boolean) => Sarvam | undefined,
    private current: () => boolean,
    private publish: () => void,
    play: (clip: Clip) => void,
    private auto: () => boolean,
    microphone: Microphone,
  ) {
    this.lines = [context.line];
    this.voice = new TopicVoice(async (text, allowed) => this.client(allowed)?.speak(text, locale(context.language)), current, play);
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
    this.voice.stop();
    if (this.view.loadingVoice !== undefined) {
      this.view.loadingVoice = undefined;
      this.publish();
    }
  }

  /** Reads a line aloud from its start: 0 for the explanation, then the replies. */
  async listen(index: number) {
    const line = this.lines[index];
    if (!Number.isInteger(index) || !line || !this.current() || this.view.mic || this.view.loadingVoice === index) return;
    this.stop();
    this.view.loadingVoice = index;
    this.view.problem = undefined;
    this.publish();
    await this.follow(this.voice.read(line.speech));
  }

  /** The panel started a clip, which leaves time to fetch the one after it. */
  clipPlaying(voice: number, part: number) {
    return this.follow(this.voice.clipPlaying(voice, part));
  }

  /** The panel no longer plays this voice. */
  voiceStopped(voice: number) {
    if (this.voice.isReading(voice)) this.stop();
  }

  /** Shows how a clip went, unless nobody was waiting for it. */
  private async follow(clip: Promise<boolean>) {
    try {
      if (!await clip) return;
    } catch (error) {
      this.view.problem = { kind: "voice", reason: failureOf(error) };
    }
    this.view.loadingVoice = undefined;
    this.publish();
  }
}
