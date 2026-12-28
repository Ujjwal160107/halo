import type { Line } from "../core/concept";
import { redact } from "../core/redact";
import type { Language, TopicStudyView } from "../shared/view";
import { failureOf, locale, type Sarvam } from "./mentor";
import { answerQuestion, topicQuiz, type Exchange, type TopicLesson } from "./topic-teacher";

export interface TopicContext extends TopicLesson {
  id: string;
  topic: string;
  language: Language;
  conversation?: string;
}

/** Lives only for the selected explanation. The transcript and spoken script never enter view state. */
export class TopicStudy {
  readonly view: TopicStudyView = { replies: [] };
  private lines: Line[];
  /** What was said so far, in the English it was checked in. */
  private recent: Exchange[] = [];
  private clip = 0;
  private last?: { index: number; audio: string };

  constructor(
    readonly context: TopicContext,
    private client: (allowed: () => boolean) => Sarvam | undefined,
    private current: () => boolean,
    private publish: () => void,
    private play: (audio: string) => void,
    private auto: () => boolean,
  ) {
    this.lines = [context.line];
  }

  async request(question?: string) {
    if (this.view.pending || !this.current()) return;
    const { topic, conversation, language, explanation, quiz } = this.context;
    const client = this.client(this.current);
    const kind = question === undefined ? "quiz" : "question";
    this.view.problem = undefined;
    this.view.pending = kind;
    this.publish();
    let speak = false;
    try {
      if (!client) { this.view.problem = { kind, reason: "key" }; return; }
      if (question === undefined) {
        this.view.quiz = await topicQuiz(client, language, topic, explanation, quiz, this.current);
      } else {
        const text = redact(question.trim().slice(0, 600));
        if (!text) return;
        const { line, answer } = await answerQuestion(client, language, { topic, conversation }, {
          explanation, recent: this.recent.slice(-3), question: text,
        }, this.current);
        if (!this.current()) return;
        this.view.replies.push({ question: text, answer: line.text });
        this.recent.push({ question: text, answer });
        this.lines.push(line);
        speak = this.auto();
      }
    } catch (error) {
      this.view.problem = { kind, reason: failureOf(error) };
    } finally {
      this.view.pending = undefined;
      if (this.current()) this.publish();
    }
    if (speak) await this.listen(this.lines.length - 1);
  }

  stop() {
    this.clip++;
    if (this.view.loadingVoice !== undefined) {
      this.view.loadingVoice = undefined;
      this.publish();
    }
  }

  async listen(index: number, silence?: () => void) {
    const line = this.lines[index];
    if (!Number.isInteger(index) || !line || !this.current() || this.view.loadingVoice === index) return;
    // Silencing the session also cancels any clip still loading. Keep a matching one.
    silence?.();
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
