import type { AgentTurn } from "../core/agent-turn";
import type { LessonWriter } from "./lesson-writer";
import { failureOf } from "./mentor";
import type { Session } from "./session";

/** Follows a coding agent: quiet while it works, then teaches from what it did. */
export class Companion {
  private turn = 0;

  constructor(
    private readonly session: Session,
    private readonly writer: LessonWriter,
  ) {}

  connected(on: boolean): void {
    this.turn++;
    this.session.agentIs(on ? "ready" : "off");
  }

  working(): void {
    this.turn++;
    this.session.agentIs("working");
  }

  /** The agent went quiet without saying it finished, for example because the learner stopped it. */
  idle(): void {
    this.session.agentIs("ready");
  }

  async finished(turn: AgentTurn): Promise<void> {
    const mine = ++this.turn;
    this.session.agentIs("reading");
    try {
      const finding = await this.writer.write(turn, this.session.language, this.session.knownTitles());
      if (finding) this.session.add(finding);
    } catch (error) {
      this.session.couldNotRead(failureOf(error));
    }
    // The agent may already be working on the next prompt.
    if (mine === this.turn) this.session.agentIs("ready");
  }
}
