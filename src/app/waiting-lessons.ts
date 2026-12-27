import type { Finding } from "../core/concept";
import type { Progress } from "../core/progress";
import { titleOf } from "../core/registry";
import { keep, rebuild, type SavedLesson } from "../core/saved-lesson";
import { relocate } from "../core/written";

/** An agent rarely leaves more lessons than this. The oldest go first. */
const MAX_SAVED = 20;

export interface LessonStore {
  progress(): Progress;
  finished(): string[];
  saveFinished(ids: string[]): void;
  /** Lessons written from an agent's work that the learner has not finished. */
  written(): SavedLesson[];
  saveWritten(lessons: SavedLesson[]): void;
}

/** Every lesson the learner has not finished, the open one included. Those from an agent's work outlive the window. */
export class WaitingLessons {
  private readonly lessons = new Map<string, Finding>();

  constructor(private readonly store: LessonStore) {}

  get size(): number {
    return this.lessons.size;
  }

  get titles(): string[] {
    return [...this.lessons.values()].map(titleOf);
  }

  get(id: string): Finding | undefined {
    return this.lessons.get(id);
  }

  inFile(file: string): Finding | undefined {
    return [...this.lessons.values()].find((f) => f.file === file);
  }

  /** Something new teaches more than something already practised. */
  pick(except?: string): Finding | undefined {
    const progress = this.store.progress();
    const waiting = [...this.lessons.values()].filter((f) => f.id !== except);
    return waiting.find((f) => !progress[f.conceptId]) ?? waiting.find((f) => progress[f.conceptId]?.status !== "practised") ?? waiting[0];
  }

  add(finding: Finding): void {
    this.put([finding]);
    this.save();
  }

  /** Lessons that were waiting when the window closed, each with its file as it is now. One whose code changed is dropped. */
  restore(waiting: { saved: SavedLesson; source?: string }[]): void {
    const found = waiting.flatMap(({ saved, source }) => (source !== undefined && !this.lessons.has(saved.id) && rebuild(saved, source)) || []);
    this.put(found);
    this.save();
  }

  /** `findings` is everything Halo sees in the file now. */
  fileChanged(file: string, source: string, findings: Finding[]): void {
    for (const [id, finding] of this.lessons) {
      if (finding.file !== file) continue;
      const moved = finding.written && relocate(finding, source);
      if (moved) this.lessons.set(id, moved);
      else this.lessons.delete(id);
    }
    this.save();
    this.put(findings);
  }

  finish(id: string): void {
    this.lessons.delete(id);
    this.save();
    this.store.saveFinished([...new Set([...this.store.finished(), id])]);
  }

  private put(findings: Finding[]): void {
    const finished = new Set(this.store.finished());
    for (const finding of findings) if (!finished.has(finding.id)) this.lessons.set(finding.id, finding);
  }

  private save(): void {
    const written = [...this.lessons.values()].flatMap((f) => (f.written && keep(f)) || []).slice(-MAX_SAVED);
    if (written.length > 0 || this.store.written().length > 0) this.store.saveWritten(written);
  }
}
