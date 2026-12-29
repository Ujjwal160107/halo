import { randomUUID } from "node:crypto";
import { nextRecall, progressList, readTopics, recordPick, sameTopic, type LearnedTopic } from "../core/learned-topics";
import type { Progress } from "../core/progress";
import type { FromView, ViewState } from "../shared/view";
import type { TopicStudy } from "./topic-study";

export interface TopicStore {
  topics(): unknown;
  saveTopics(topics: LearnedTopic[] | undefined): PromiseLike<void>;
}

/** One recall offer across code lessons and this workspace's chat quizzes. */
export class Reviews {
  private topics: LearnedTopic[];
  private open?: ViewState["topicRecall"];

  constructor(private store: TopicStore, private now: () => Date) {
    this.topics = readTopics(store.topics());
  }

  private due(progress: Progress) {
    if (this.open && this.open.quiz.picked === undefined) return;
    return nextRecall(progress, this.topics, this.now());
  }

  view(progress: Progress, lessonOpen: boolean): Pick<ViewState, "progress" | "recall" | "topicRecall"> {
    const due = lessonOpen ? undefined : this.due(progress);
    const title = due?.kind === "code" ? progress[due.id]!.title : due?.topic.title;
    return {
      progress: progressList(progress, this.topics),
      recall: title ? { title } : undefined,
      topicRecall: lessonOpen ? undefined : this.open,
    };
  }

  /** Only a code recall needs a lesson. A saved quiz never starts speech or prepares a lesson. */
  start(progress: Progress): string | undefined {
    const due = this.due(progress);
    if (!due) return;
    if (due.kind === "code") {
      this.open = undefined;
      return due.id;
    }
    const { title, language, quiz } = due.topic;
    this.open = { title, language, quiz: { ...quiz, quizId: randomUUID() } };
  }

  async pick({ quizId, index }: Extract<FromView, { type: "pickQuiz" }>, study?: TopicStudy) {
    const recall = this.open?.quiz.quizId === quizId;
    const target = recall ? this.open : study && { title: study.context.topic, language: study.context.language, quiz: study.view.quiz };
    const quiz = target?.quiz;
    if (!quizId || !target || !quiz || quiz.quizId !== quizId || quiz.picked !== undefined ||
        !Number.isInteger(index) || index < 0 || index >= quiz.options.length) return;
    quiz.picked = { index, right: index === quiz.correct };
    this.topics = recordPick(this.topics, target.title, target.language, quiz, quiz.picked.right, recall, this.now());
    // The recall on screen asks an older quiz on this topic. Answering it later would undo this one.
    if (!recall && this.open && sameTopic(this.open.title, target.title)) this.open = undefined;
    await this.store.saveTopics(this.topics);
  }

  async forget() {
    await this.store.saveTopics(undefined);
    this.topics = [];
    this.open = undefined;
  }
}
