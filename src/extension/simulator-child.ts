import type { ExerciseId } from "../core/exercises";
import { simulate } from "../core/simulate";

process.once("message", async ({ exercise, source }: { exercise: ExerciseId; source: string }) => {
  process.send?.(await simulate(exercise, source));
});
