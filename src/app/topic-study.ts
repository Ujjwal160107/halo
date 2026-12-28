import type { Line } from "../core/concept";
import { SarvamError } from "../sarvam/client";
import { redact } from "../core/redact";
import type { Language, TopicStudyView } from "../shared/view";
import { Dictation, type Microphone } from "./dictation";
import { failureOf, locale, type Sarvam } from "./mentor";
import { unheardNotice } from "./phrases";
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
  private clip = 0;
  private last?: { index: number; audio: string };
  private readonly dictation: Dictation;

  constructor(
    readonly context: TopicContext,
    private client: (allowed: () => boolean) => Sarvam | undefined,
    private current: () => boolean,
    private publish: () => void,
    private play: (audio: string) => void,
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
    if (this.view.pending || this.view.mic || !this.current()) return;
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
        this.view.quiz = await topicQuiz(client, language, topic, explanation, quiz, this.current);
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

  stop() {
    this.clip++;
    if (this.view.loadingVoice !== undefined) {
      this.view.loadingVoice = undefined;
      this.publish();
    }
  }

  async listen(index: number) {
    const line = this.lines[index];
    if (!Number.isInteger(index) || !line || !this.current() || this.view.mic || this.view.loadingVoice === index) return;
    const clip = ++this.clip;
    const wanted = () => this.current() && this.clip === clip;
    this.view.loadingVoice = index;
    this.view.problem = undefined;
    this.publish();
    try {
      const audio = this.last?.index === index ? this.last.audio :
        await this.client(wanted)?.speak(line.speech, locale(this.context.language));
      if (!wanted()) return;
      if (!audio) throw new Error("No audio");
      this.last = { index, audio };
      this.play(audio);
    } catch (error) {
      if (wanted()) this.view.problem = { kind: "voice", reason: failureOf(error) };
    } finally {
      if (wanted()) this.stop();
    }
  }
}
