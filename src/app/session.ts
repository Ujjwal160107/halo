import type { Finding, Lesson, Line } from "../core/concept";
import { advance, type Progress } from "../core/progress";
import { callsAfterFix, checkFix, CONCEPTS, conceptById } from "../core/registry";
import type { Activity, CallRow, ChallengeStatus, Language, Turn, ViewState } from "../shared/view";
import { failureOf, type Context, type Mentor } from "./mentor";
import { FAILURES, NOTICES } from "./phrases";

export interface Recording {
  stop(): Promise<{ wav: Uint8Array; seconds: number }>;
}

/** What the session needs from the outside world. The VS Code side implements this. */
export interface Host {
  render(state: ViewState): void;
  level(level: number): void;
  play(audio: string): void;
  silence(): void;
  /** `notes` arrive only after the learner has answered. */
  highlight(finding: Finding | undefined, notes: Lesson["notes"]): void;
  openSandbox(finding: Finding): Promise<void>;
  /** Rejects with a message the learner can act on. */
  record(onLevel: (level: number) => void, onEnd: () => void): Promise<Recording>;
}

export interface Store {
  progress(): Progress;
  saveProgress(progress: Progress): void;
  finished(): string[];
  saveFinished(ids: string[]): void;
}

export interface Settings {
  language: Language;
  speakReplies: boolean;
  hasKey: boolean;
}

interface Active {
  finding: Finding;
  turns: Turn[];
  answered: boolean;
  challenge: ChallengeStatus;
  /** Counted from the learner's own fix. */
  fixedCalls?: CallRow[];
}

class MicrophoneError extends Error {}

/** Owns the current lesson and decides what happens next. No VS Code, no HTTP. */
export class Session {
  private readonly queue = new Map<string, Finding>();
  private active?: Active;
  private activity: Activity = "idle";
  private notice?: string;
  private recording?: Recording;
  /** Changes whenever the learner moves on, so late replies can be recognised and dropped. */
  private epoch = 0;

  constructor(
    private readonly host: Host,
    private readonly mentor: Mentor,
    private readonly store: Store,
    private settings: Settings,
  ) {}

  get waiting(): number {
    return this.queue.size;
  }

  configure(settings: Partial<Settings>): void {
    this.settings = { ...this.settings, ...settings };
    if (settings.speakReplies === false) this.host.silence();
    if (settings.hasKey) this.notice = undefined;
    this.render();
  }

  /** A project file changed. `findings` is everything Halo sees in it now. */
  fileChanged(file: string, source: string, findings: Finding[]): void {
    const finished = new Set(this.store.finished());
    for (const [id, finding] of this.queue) if (finding.file === file) this.queue.delete(id);
    for (const finding of findings) if (!finished.has(finding.id)) this.queue.set(finding.id, finding);

    if (this.active?.finding.file === file) {
      const current = this.queue.get(this.active.finding.id);
      // Fixing it in the real project counts just as much as fixing the copy.
      if (current) this.active.finding = current;
      else this.judge(source);
    }
    if (!this.active) this.start();
    this.render();
  }

  /** Brings a file's lesson forward because the learner asked for it. */
  focusFile(file: string): boolean {
    const next = [...this.queue.values()].find((f) => f.file === file);
    if (!next) return false;
    if (this.active?.finding.id !== next.id) this.start(next);
    this.render();
    return true;
  }

  async submit(text: string, seconds?: number): Promise<void> {
    const active = this.active;
    const learner = text.trim();
    if (!active || !learner || this.activity === "thinking") return;
    this.host.silence();
    this.notice = undefined;
    active.turns.push({ who: "you", text: learner, seconds });
    const epoch = ++this.epoch;
    this.setActivity("thinking");

    const context = this.context(active);
    const first = !active.answered;
    const reply = first ? await this.mentor.answer(context, learner) : await this.mentor.followUp(context, active.turns);
    if (epoch !== this.epoch) return;

    if (first) {
      active.answered = true;
      this.reach(active, "verdict" in reply && reply.verdict === "correct" ? "understood" : "met");
    }
    if (reply.line) active.turns.push({ who: "halo", text: reply.line.text });
    this.notice = reply.notice;
    this.setActivity("idle");
    if (reply.line) await this.say(reply.line, epoch);
  }

  /** The learner would rather see the answer than guess. */
  reveal(): Promise<void> {
    if (this.active?.answered) return Promise.resolve();
    return this.submit(this.settings.language === "hinglish" ? "Pata nahi" : "I don't know");
  }

  async hear(): Promise<void> {
    if (this.active) await this.say(this.context(this.active).lesson.question, this.epoch, true);
  }

  async toggleMic(): Promise<void> {
    if (this.activity === "listening") return this.finishRecording();
    if (!this.active || this.activity !== "idle") return;
    this.host.silence();
    this.notice = undefined;
    if (!this.settings.hasKey) {
      this.notice = NOTICES[this.settings.language].voiceNeedsKey;
      return this.render();
    }
    const epoch = ++this.epoch;
    this.setActivity("listening");
    try {
      const recording = await this.host.record(
        (level) => this.host.level(level),
        () => void this.finishRecording(),
      );
      // They moved on while the microphone was opening: do not leave it on.
      if (epoch !== this.epoch) return void recording.stop().catch(() => undefined);
      this.recording = recording;
    } catch (error) {
      if (epoch !== this.epoch) return;
      this.notice = (error as Error).message;
      this.setActivity("idle");
    }
  }

  async openSandbox(): Promise<void> {
    const active = this.active;
    if (!active?.answered) return;
    await this.host.openSandbox(active.finding);
    if (active.challenge !== "fixed") active.challenge = "open";
    this.render();
  }

  /** The sandbox copy was saved. */
  sandboxSaved(findingId: string, source: string): void {
    if (this.active?.finding.id !== findingId) return;
    this.judge(source);
    this.render();
  }

  next(): void {
    if (this.active) {
      const { id } = this.active.finding;
      this.queue.delete(id);
      this.store.saveFinished([...new Set([...this.store.finished(), id])]);
    }
    this.start();
    this.render();
  }

  render(): void {
    const { active } = this;
    this.host.highlight(active?.finding, active?.answered ? this.context(active).lesson.notes : []);
    this.host.render(this.view());
  }

  dispose(): void {
    this.epoch++;
    void this.recording?.stop().catch(() => undefined);
  }

  private start(finding = this.pick()): void {
    this.epoch++;
    this.host.silence();
    void this.recording?.stop().catch(() => undefined);
    this.recording = undefined;
    this.activity = "idle";
    this.notice = undefined;
    this.active = finding && { finding, turns: [], answered: false, challenge: "ready" };
  }

  /** Something new teaches more than something already practised. */
  private pick(): Finding | undefined {
    const progress = this.store.progress();
    const waiting = [...this.queue.values()];
    return waiting.find((f) => !progress[f.conceptId]) ?? waiting.find((f) => progress[f.conceptId]?.status !== "practised") ?? waiting[0];
  }

  private judge(source: string): void {
    const active = this.active!;
    if (active.challenge === "fixed") return;
    const result = checkFix(source, active.finding);
    active.challenge = result;
    if (result === "fixed") {
      active.fixedCalls = callsAfterFix(source, active.finding);
      this.reach(active, "practised");
    }
  }

  private reach(active: Active, status: "met" | "understood" | "practised"): void {
    const before = this.store.progress();
    const after = advance(before, active.finding.conceptId, status, new Date());
    if (after !== before) this.store.saveProgress(after);
  }

  private async finishRecording(): Promise<void> {
    const { recording, active, epoch } = this;
    // Stopped before the microphone finished opening.
    if (!recording || !active) return;
    this.recording = undefined;
    this.setActivity("transcribing");
    try {
      const { wav, seconds } = await recording.stop().catch((error: Error) => {
        throw new MicrophoneError(error.message);
      });
      const text = seconds < 0.4 ? "" : await this.mentor.transcribe(this.context(active), wav);
      if (epoch !== this.epoch) return;
      this.activity = "idle";
      if (text) return await this.submit(text, seconds);
      this.notice = NOTICES[this.settings.language].heardNothing;
    } catch (error) {
      if (epoch !== this.epoch) return;
      const failure = failureOf(error);
      const { language } = this.settings;
      this.notice =
        error instanceof MicrophoneError ? `${NOTICES[language].micFailed} (${error.message.trim()})`
        : failure === "key" || failure === "credits" ? FAILURES[language][failure]
        : NOTICES[language].notTranscribed;
    }
    this.setActivity("idle");
  }

  private async say(line: Line, epoch: number, asked = false): Promise<void> {
    if (!asked && !this.settings.speakReplies) return;
    const audio = await this.mentor.speak(line, this.settings.language);
    if (audio && epoch === this.epoch && this.activity === "idle") this.host.play(audio);
  }

  private context(active: Active): Context {
    const { language } = this.settings;
    return { finding: active.finding, language, lesson: conceptById(active.finding.conceptId).lesson(active.finding, language) };
  }

  private setActivity(activity: Activity): void {
    this.activity = activity;
    this.render();
  }

  private view(): ViewState {
    const { language, hasKey, speakReplies } = this.settings;
    const progress = this.store.progress();
    const state: ViewState = {
      language,
      hasKey,
      speakReplies,
      activity: this.activity,
      waiting: Math.max(0, this.queue.size - (this.active && this.queue.has(this.active.finding.id) ? 1 : 0)),
      notice: this.notice,
      progress: CONCEPTS.filter((c) => progress[c.id]).map((c) => ({ title: c.title, status: progress[c.id]!.status })),
    };
    const { active } = this;
    if (!active) return state;
    const { lesson } = this.context(active);
    const { challenge } = lesson;
    const messages: Partial<Record<ChallengeStatus, string>> = {
      fixed: challenge.fixed,
      "still-there": challenge.stillThere,
      removed: challenge.removed,
      syntax: NOTICES[language].badSyntax,
    };
    state.lesson = {
      id: active.finding.id,
      title: conceptById(active.finding.conceptId).title,
      file: active.finding.file,
      line: active.finding.focus.line,
      question: lesson.question.text,
      turns: active.turns,
      answered: active.answered,
      picture: active.answered ? withFix(lesson.picture, active.fixedCalls) : undefined,
      challenge: active.answered
        ? { title: challenge.title, body: NOTICES[language].challengeBody, goal: challenge.goal, status: active.challenge, message: messages[active.challenge] }
        : undefined,
    };
    return state;
  }
}

function withFix(picture: Lesson["picture"], fixed: CallRow[] | undefined): Lesson["picture"] {
  return picture?.kind === "calls" && fixed ? { ...picture, rows: fixed } : picture;
}
