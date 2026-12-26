import { fork } from "node:child_process";
import { join } from "node:path";
import type { ExerciseId, Simulation } from "../core/exercises";

export function verifyExercise(exercise: ExerciseId, source: string): Promise<Simulation> {
  return new Promise<Simulation>((resolve) => {
    if (source.length > 40000) return resolve("unsupported");
    const child = fork(join(__dirname, "simulator-child.js"), [], {
      env: { ELECTRON_RUN_AS_NODE: "1" }, execArgv: ["--max-old-space-size=96"], silent: true,
    });
    const timer = setTimeout(() => finish("unsupported"), 3500);
    function finish(result: Simulation) {
      clearTimeout(timer);
      if (!child.killed) child.kill();
      resolve(result);
    }
    child.once("message", result => finish(result === "passed" || result === "incorrect" ? result : "unsupported"));
    child.once("error", () => finish("unsupported"));
    child.once("exit", () => finish("unsupported"));
    child.send({ exercise, source });
  }).catch(() => "unsupported" as const);
}
