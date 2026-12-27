import type { Finding, FixResult, Lesson, Line } from "../core/concept";
import { EXERCISES, type ExerciseId, type Simulation } from "../core/exercises";
import { reworded, type ShownWords, type Words } from "../core/live";
import { advance, type Progress } from "../core/progress";
import { dueRecall, recalled } from "../core/recall";
import { sampleFinding } from "../core/recall-samples";
import { callsAfterFix, checkFix, lessonFor, titleOf } from "../core/registry";
import { relocate } from "../core/written";
import { isKeyProblem, type Activity, type AgentStatus, type CallRow, type ChallengeStatus, type ConceptStatus, type Language, type SarvamFailure, type Turn, type Verdict, type ViewState } from "../shared/view";
import type { FixFeedback, Outcome } from "./fix-feedback";
import type { LiveLessons } from "./live-lessons";
import { builtIn, failureOf, type Context, type Mentor } from "./mentor";
import { failureNotice, NOTICES, noticeOf, sarvamNotice, type Notice } from "./phrases";
import { within } from "./time-limit";

/** How long a learner waits before the built-in question takes over. Live lessons took 0.3 to 1.7 seconds. */
const LESSON_LIMIT_MS = 4000;

/** An agent rarely leaves more lessons than this. The oldest go first. */
const MAX_WAITING_SAVED = 20;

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
  /** Runs the practice copy of a bundled exercise. Undefined for any other code. */
  verifyPractice?(finding: Finding, source: string): { exercise: ExerciseId; result: Promise<Simulation> } | undefined;
  /** Rejects with `NoRecorder` when the learner has to install something first. */
  record(onLevel: (level: number) => void, onEnd: () => void): Promise<Recording>;
}

export interface Store {
  progress(): Progress;
  saveProgress(progress: Progress): void;
  finished(): string[];
  saveFinished(ids: string[]): void;
  /** Lessons written from an agent's work that the learner has not finished. */
  written(): Finding[];
  saveWritten(findings: Finding[]): void;
}

export interface Settings {
  language: Language;
  speakReplies: boolean;
  hasKey: boolean;
  /** Whether the learner can see the panel. Nothing is written for a lesson nobody is looking at. */
  visible: boolean;
}

interface Active {
  finding: Finding;
  /** The question is still being written. */
  preparing?: boolean;
  /** What a model wrote for this lesson. Without them it uses the built-in words. */
  words?: ShownWords;
  turns: Turn[];
  answered: boolean;
  /** Only built-in replies can be rendered again in a different language. */
  correction?: { index: number; verdict: Verdict };
  challenge: ChallengeStatus;
  /** Counted from the learner's own fix. */
  fixedCalls?: CallRow[];
  simulation?: { exercise: ExerciseId; status: "running" | Simulation };
  /** What a model said about the last save. */
  hint?: { language: Language; text: string };
  save?: number;
  /** The line it points at was edited away, so there is nothing to highlight. */
  lost?: boolean;
  /** A recall question about Halo's own sample. There is no file to highlight, practise on or finish. */
  recall?: boolean;
}

/** Nothing on this computer can record. */
export class NoRecorder extends Error {
  constructor(readonly help: "noRecorderLinux" | "noRecorderMac" | "noRecorderWindows") {
    super(help);
  }
}

class MicrophoneError extends Error {}

/** Owns the current lesson and decides what happens next. No VS Code, no HTTP. */
export class Session {
  private readonly queue = new Map<string, Finding>();
  private active?: Active;
  private agent: AgentStatus = "off";
  private activity: Activity = "idle";
  private notice?: Notice;
  private recording?: Recording;
  /** Changes whenever the learner moves on, so late replies can be recognised and dropped. */
  private epoch = 0;
  /** Changes whenever a clip is asked for or silenced, so one that is still loading can be dropped. */
  private clip = 0;
  /** The clip of the question, while it is loading. Pressing again would only pay for it twice. */
  private question?: number;

  constructor(
    private readonly host: Host,
    private readonly mentor: Mentor,
    private readonly store: Store,
    private settings: Settings,
    private readonly lessons: Pick<LiveLessons, "saved" | "write" | "drop">,
    private readonly feedback: Pick<FixFeedback, "on">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get waiting(): number {
    return this.queue.size;
  }

  get language(): Language {
    return this.settings.language;
  }

  /** What not to teach again. */
  knownTitles(): string[] {
    const met = Object.values(this.store.progress()).map((p) => p.title);
    return [...new Set([...met, ...[...this.queue.values()].map(titleOf)])];
  }

  /** While the agent is working its code is still changing, so new lessons wait. */
  agentIs(status: AgentStatus): void {
    this.agent = status;
    // The code this question is about may be about to change. It goes back to waiting.
    if (status === "working" && this.active?.preparing && !this.active.recall) this.start(undefined);
    this.startIfFree();
    this.render();
  }

  /** A lesson written from an agent's work. */
  add(finding: Finding): void {
    if (this.store.finished().includes(finding.id)) return;
    this.queue.set(finding.id, finding);
    this.saveWritten();
    this.startIfFree();
    this.render();
  }

  /** Lessons that were waiting when the window closed, each with its file as it is now. One whose code changed is dropped. */
  restore(waiting: { finding: Finding; source?: string }[]): void {
    const finished = this.store.finished();
    for (const { finding, source } of waiting) {
      if (!source?.includes(finding.snippet) || finished.includes(finding.id) || this.queue.has(finding.id)) continue;
      const found = relocate(finding, source);
      if (found) this.queue.set(found.id, found);
    }
    this.saveWritten();
    this.startIfFree();
    this.render();
  }

  couldNotRead(failure: SarvamFailure): void {
    this.notice = failureNotice(this.settings.language, failure, "notRead");
    this.render();
  }

  configure(settings: Partial<Settings>): void {
    const languageChanged = settings.language !== undefined && settings.language !== this.settings.language;
    this.settings = { ...this.settings, ...settings };
    // Already on screen: words saved in the new language, or the built-in ones. Nothing is written over an open question.
    if (languageChanged && this.active) this.show(this.active, this.lessons.saved(this.active.finding, this.settings.language));
    if (languageChanged && this.active?.correction) {
      const { index, verdict } = this.active.correction;
      this.active.turns[index] = { who: "halo", text: builtIn(this.context(this.active), verdict).text };
    }
    if (languageChanged || settings.speakReplies === false) this.silence();
    if (settings.hasKey || languageChanged) this.notice = undefined;
    if (this.active?.preparing) void this.prepare(this.active);
    this.render();
  }

  /** A project file changed. `findings` is everything Halo sees in it now. */
  fileChanged(file: string, source: string, findings: Finding[], schema?: string): void {
    const finished = new Set(this.store.finished());
    for (const [id, finding] of this.queue) {
      if (finding.file !== file) continue;
      const moved = finding.written && relocate(finding, source);
      if (moved) this.queue.set(id, moved);
      else this.queue.delete(id);
    }
    this.saveWritten();
    for (const finding of findings) if (!finished.has(finding.id)) this.queue.set(finding.id, finding);

    if (this.active?.finding.file === file) {
      const current = this.queue.get(this.active.finding.id);
      if (this.active.preparing) {
        // Nothing has been asked yet, so a problem that is gone needs no lesson.
        this.active.finding = current ?? this.active.finding;
        if (current) void this.prepare(this.active);
        else this.start(undefined);
      }
      // Fixing it in the real project counts just as much as fixing the copy.
      else if (current) this.active.finding = current;
      else if (!this.active.finding.written) this.judge(source, schema);
      if (this.active) this.active.lost = !current && !!this.active.finding.written;
    }
    this.startIfFree();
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
    if (!active || active.preparing || !learner || this.activity === "thinking") return;
    this.silence();
    this.notice = undefined;
    active.turns.push({ who: "you", text: learner, seconds });
    const epoch = ++this.epoch;
    this.setActivity("thinking");

    const context = this.context(active);
    // Fetched while the Roman text is still being made, so Halo starts talking about a second sooner.
    let audio: Promise<string | undefined> | undefined;
    const fetchVoice = (speech: string) => {
      if (epoch !== this.epoch || !this.settings.speakReplies) return;
      audio = this.mentor.speak(speech, context.language);
      // say() handles a failure. This only stops an unused clip from being reported as unhandled.
      audio.catch(() => {});
    };
    const answer = active.answered ? undefined : await this.mentor.answer(context, learner, fetchVoice);
    const reply = answer ?? (await this.mentor.followUp(context, active.turns, fetchVoice));
    if (epoch !== this.epoch) return;

    if (answer) {
      active.answered = true;
      if (answer.isBuiltIn) {
        active.correction = { index: active.turns.length, verdict: answer.verdict };
        if (context.language !== this.settings.language) reply.line = builtIn(this.context(active), answer.verdict);
      }
      this.credit(active, answer.verdict);
    }
    if (reply.line) active.turns.push({ who: "halo", text: reply.line.text });
    this.notice = reply.notice;
    this.setActivity("idle");
    if (reply.line && this.settings.speakReplies) await this.say(reply.line, false, audio);
  }

  /** The learner would rather see the answer than guess. */
  reveal(): Promise<void> {
    if (this.active?.answered) return Promise.resolve();
    return this.submit({ hinglish: "Pata nahi", hindi: "पता नहीं", english: "I don't know" }[this.settings.language]);
  }

  async hear(): Promise<void> {
    if (!this.active || this.active.preparing || this.question === this.clip) return;
    this.notice = undefined;
    this.render();
    const said = this.say(this.context(this.active).lesson.question, true);
    const clip = (this.question = this.clip);
    await said;
    if (this.question === clip) this.question = undefined;
  }

  async toggleMic(): Promise<void> {
    if (this.activity === "listening") {
      if (this.recording) return this.finishRecording();
      // Still opening. Moving the epoch on makes it close as soon as it is ready.
      this.epoch++;
      return this.setActivity("idle");
    }
    if (!this.active || this.active.preparing || this.activity !== "idle") return;
    this.silence();
    this.notice = undefined;
    if (!this.settings.hasKey) {
      this.notice = noticeOf(this.settings.language, "voiceNeedsKey");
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
      if (epoch !== this.epoch) return discard(recording);
      this.recording = recording;
    } catch (error) {
      if (epoch !== this.epoch) return;
      this.notice = error instanceof NoRecorder ? noticeOf(this.settings.language, error.help) : this.micFailed(error as Error);
      this.setActivity("idle");
    }
  }

  async openSandbox(): Promise<void> {
    const active = this.active;
    if (!active?.answered || active.finding.written || active.recall) return;
    const opened = await this.host.openSandbox(active.finding).then(() => true, () => false);
    // They moved on while it was opening, so the notice now belongs to another lesson.
    if (this.active !== active) return;
    this.notice = opened ? undefined : noticeOf(this.settings.language, "sandboxFailed");
    if (opened && active.challenge !== "fixed") active.challenge = "open";
    this.render();
  }

  /** The sandbox copy was saved. */
  sandboxSaved(findingId: string, source: string): void {
    const active = this.active;
    if (!active || active.finding.id !== findingId) return;
    const save = active.save = (active.save ?? 0) + 1;
    active.simulation = undefined;
    active.hint = undefined;
    active.fixedCalls = undefined;
    active.challenge = "open";
    const checked = checkFix(source, active.finding);
    // The syntax check only knows a few shapes of a fix. Where the copy can run, its behaviour decides.
    const practice = checked === "fixed" || checked === "removed" ? this.host.verifyPractice?.(active.finding, source) : undefined;
    if (!practice) {
      this.settle(active, checked, source);
      this.render();
      return void this.explainEdit(active, checked, source);
    }
    const { exercise, result } = practice;
    active.simulation = { exercise, status: "running" };
    this.render();
    void result.then((status) => {
      if (active !== this.active || save !== active.save) return;
      active.simulation = { exercise, status };
      if (status === "passed") this.settle(active, "fixed", source);
      this.render();
      void this.explainEdit(active, status, source);
    });
  }

  /** The built-in message is already on screen. A good hint about this same save takes its place. */
  private async explainEdit(active: Active, outcome: Outcome, source: string): Promise<void> {
    const { save, finding } = active;
    const { language, visible } = this.settings;
    const message = this.messageFor(active);
    if (!visible || !message) return;
    const current = () => active === this.active && save === active.save;
    const text = await this.feedback.on({ finding, source, outcome, message, language }, current);
    if (!text || !current()) return;
    active.hint = { language, text };
    this.render();
  }

  /** The learner accepted the recall on offer. */
  startRecall(): void {
    if (this.active) return;
    const due = dueRecall(this.store.progress(), this.now());
    if (due) this.start(sampleFinding(due), true);
    this.render();
  }

  next(): void {
    if (this.active && !this.active.recall) {
      const { id } = this.active.finding;
      this.queue.delete(id);
      this.saveWritten();
      this.store.saveFinished([...new Set([...this.store.finished(), id])]);
    }
    this.active = undefined;
    this.start(this.agent === "working" ? undefined : this.pick());
    this.render();
  }

  /** Every change ends here, so this also decides what is worth writing next. */
  render(): void {
    const { active } = this;
    this.writeAhead();
    this.host.highlight(active?.lost || active?.recall ? undefined : active?.finding, active?.answered ? this.context(active).lesson.notes : []);
    this.host.render(this.view());
  }

  dispose(): void {
    this.epoch++;
    this.clip++;
    this.lessons.drop();
    discard(this.recording);
  }

  private startIfFree(): void {
    if (this.active || this.agent === "working") return;
    const next = this.pick();
    // Starting clears the notice, so only start when there is a lesson to show instead.
    if (next) this.start(next);
  }

  private start(finding: Finding | undefined, recall = false): void {
    this.epoch++;
    this.silence();
    discard(this.recording);
    this.recording = undefined;
    this.activity = "idle";
    this.notice = undefined;
    this.active = finding && { finding, turns: [], answered: false, challenge: "ready", recall };
    if (this.active && !finding!.written) void this.prepare(this.active);
  }

  /** Has the question written before it is shown. What was saved, or no key, needs no waiting. */
  private async prepare(active: Active): Promise<void> {
    const { finding } = active;
    const { language, hasKey, visible } = this.settings;
    const epoch = ++this.epoch;
    const saved = this.lessons.saved(finding, language);
    active.preparing = !saved && hasKey;
    if (!active.preparing) return this.show(active, saved);
    // It is asked for when the panel opens.
    if (!visible) return;
    let failure: SarvamFailure | undefined;
    const words = await within(LESSON_LIMIT_MS, this.lessons.write(finding, language)).catch((error) => void (failure = failureOf(error)));
    if (epoch !== this.epoch) return;
    active.preparing = false;
    this.show(active, words ?? undefined);
    if (failure && isKeyProblem(failure)) this.notice = sarvamNotice(language, failure);
    this.render();
  }

  private show(active: Active, words: Words | undefined): void {
    const { language } = this.settings;
    const { facts } = lessonFor(active.finding, language);
    active.words = words && { ...words, language, facts, snippet: active.finding.snippet };
  }

  /** Once a lesson is answered the next is written, so it opens at once. Never more than one: each costs the learner money. */
  private writeAhead(): void {
    const { active } = this;
    const { language, hasKey, visible } = this.settings;
    if (active?.preparing) return;
    const next = active?.answered && hasKey && visible && this.agent !== "working" ? this.pick(active.finding.id) : undefined;
    // A failure is met again, and dealt with, when the lesson opens.
    if (next && !next.written && !this.lessons.saved(next, language)) this.lessons.write(next, language).catch(() => {});
    else this.lessons.drop();
  }

  private saveWritten(): void {
    const written = [...this.queue.values()].filter((f) => f.written).slice(-MAX_WAITING_SAVED);
    if (written.length > 0 || this.store.written().length > 0) this.store.saveWritten(written);
  }

  /** Something new teaches more than something already practised. */
  private pick(except?: string): Finding | undefined {
    const progress = this.store.progress();
    const waiting = [...this.queue.values()].filter((f) => f.id !== except);
    return waiting.find((f) => !progress[f.conceptId]) ?? waiting.find((f) => progress[f.conceptId]?.status !== "practised") ?? waiting[0];
  }

  private judge(source: string, schema?: string): void {
    const active = this.active!;
    if (active.challenge === "fixed") return;
    // The original is newer than the practice copy, so drop that copy's result and any run in progress.
    active.simulation = undefined;
    active.hint = undefined;
    active.save = (active.save ?? 0) + 1;
    this.settle(active, checkFix(source, active.finding, schema), source);
  }

  private settle(active: Active, result: FixResult, source: string): void {
    active.challenge = result;
    if (result === "fixed") {
      active.fixedCalls = callsAfterFix(source, active.finding);
      this.reach(active, "practised");
    }
  }

  /** What the first answer to a question says about the learner. */
  private credit(active: Active, verdict: Verdict): void {
    if (active.recall) this.store.saveProgress(recalled(this.store.progress(), active.finding.conceptId, verdict, this.now()));
    else this.reach(active, verdict === "correct" ? "understood" : "met");
  }

  private reach(active: Active, status: ConceptStatus): void {
    const before = this.store.progress();
    const after = advance(before, active.finding.conceptId, titleOf(active.finding), status, this.now());
    if (after !== before) this.store.saveProgress(after);
  }

  private async finishRecording(): Promise<void> {
    const { recording, active, epoch } = this;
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
      this.notice = noticeOf(this.settings.language, "heardNothing");
    } catch (error) {
      if (epoch !== this.epoch) return;
      this.notice = error instanceof MicrophoneError ? this.micFailed(error) : failureNotice(this.settings.language, failureOf(error), "notTranscribed");
    }
    this.setActivity("idle");
  }

  private micFailed(error: Error): Notice {
    return { text: `${NOTICES[this.settings.language].micFailed} (${error.message.trim()})` };
  }

  private async say(line: Line, asked = false, audio = this.mentor.speak(line.speech, this.settings.language)): Promise<void> {
    const clip = ++this.clip;
    try {
      const sound = await audio;
      if (sound && clip === this.clip && this.activity === "idle") this.host.play(sound);
    } catch (error) {
      // A reply is already on screen, so only a clip they asked for is missed.
      if (!asked || clip !== this.clip) return;
      this.notice = failureNotice(this.settings.language, failureOf(error), "notSpoken");
      this.render();
    }
  }

  /** Stops the clip that is playing, and any that is still loading. */
  private silence(): void {
    this.clip++;
    this.host.silence();
  }

  private context(active: Active): Context {
    const { language } = this.settings;
    const { finding, words } = active;
    return { finding, language, lesson: reworded(lessonFor(finding, language), finding, language, words) };
  }

  private setActivity(activity: Activity): void {
    this.activity = activity;
    this.render();
  }

  /** What code says about the last save. */
  private messageFor(active: Active): string | undefined {
    const { language } = this.settings;
    const { challenge } = this.context(active).lesson;
    if (active.simulation) return EXERCISES[active.simulation.exercise].messages[language][active.simulation.status];
    const messages: Partial<Record<ChallengeStatus, string>> = {
      fixed: challenge?.fixed,
      "still-there": challenge?.stillThere,
      removed: challenge?.removed,
      syntax: NOTICES[language].badSyntax,
    };
    return messages[active.challenge];
  }

  private view(): ViewState {
    const { language, hasKey, speakReplies } = this.settings;
    const progress = this.store.progress();
    const state: ViewState = {
      agent: this.agent,
      language,
      hasKey,
      speakReplies,
      activity: this.activity,
      waiting: Math.max(0, this.queue.size - (this.active && this.queue.has(this.active.finding.id) ? 1 : 0)),
      notice: this.notice?.text,
      noticeAboutKey: this.notice?.aboutKey,
      progress: Object.values(progress).map(({ title, status }) => ({ title, status })),
    };
    const { active } = this;
    if (!active) {
      const due = dueRecall(progress, this.now());
      return due ? { ...state, recall: { title: progress[due]!.title } } : state;
    }
    const { lesson } = this.context(active);
    const { challenge } = lesson;
    const hint = active.hint?.language === language ? active.hint.text : undefined;
    state.lesson = {
      id: active.finding.id,
      title: titleOf(active.finding),
      status: progress[active.finding.conceptId]?.status,
      file: active.finding.file,
      line: active.finding.focus.line,
      written: !!active.finding.written,
      live: !active.preparing && lesson.question === active.words?.question,
      sample: active.recall ? active.finding.snippet : undefined,
      question: active.preparing ? NOTICES[language].preparing : lesson.question.text,
      preparing: active.preparing,
      turns: active.turns,
      answered: active.answered,
      picture: active.answered ? pictureNow(lesson.picture, active) : undefined,
      challenge: challenge && active.answered && !active.recall
        ? { title: challenge.title, body: NOTICES[language].challengeBody, goal: challenge.goal, status: active.challenge, message: hint ?? this.messageFor(active), live: hint !== undefined }
        : undefined,
    };
    return state;
  }
}

/** Once it is fixed, calls are drawn again with the new cost. The other pictures show a problem that is gone. */
function pictureNow(picture: Lesson["picture"], { challenge, fixedCalls }: Active): Lesson["picture"] {
  if (challenge !== "fixed") return picture;
  if (picture?.kind !== "calls") return undefined;
  return fixedCalls ? { ...picture, rows: fixedCalls, originalRows: picture.rows } : picture;
}

/** Closes a microphone nobody is waiting for. What it heard, and any failure, no longer matter. */
function discard(recording: Recording | undefined): void {
  void recording?.stop().catch(() => undefined);
}
