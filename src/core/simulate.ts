import { stripTypeScriptTypes } from "node:module";
import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import { EXERCISES, type ExerciseId, type Simulation } from "./exercises";
import { ordersScenario } from "./scenarios/orders";
import { stockScenario } from "./scenarios/stock";

const SCENARIOS: Record<ExerciseId, string> = { orders: ordersScenario, stock: stockScenario };

/** Runs a practice copy against its exercise's fake database. No guest bindings to Node, disk or network. */
export async function simulate(exercise: ExerciseId, source: string): Promise<Simulation> {
  if (source.length > 40000) return "unsupported";
  try {
    const js = stripTypeScriptTypes(source).replace(/^\s*import\s+.*$/gm, "").replace(/\bexport\s+/g, "");
    // Pass a factory so learner code cannot see the scenario's local variables.
    return await evaluate(`(async create => {${SCENARIOS[exercise]}})(function(db) { ${js}\n return ${EXERCISES[exercise].scopeName}; })`);
  } catch {
    return "unsupported";
  }
}

async function evaluate(script: string): Promise<Simulation> {
  const module = await newQuickJSWASMModuleFromVariant(variant);
  const vm = module.newContext();
  vm.runtime.setMemoryLimit(16 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  const deadline = Date.now() + 650;
  vm.runtime.setInterruptHandler(() => Date.now() > deadline);
  try {
    const promise = vm.unwrapResult(vm.evalCode(script));
    try {
      vm.unwrapResult(vm.runtime.executePendingJobs(2000));
      const result = vm.getPromiseState(promise);
      if (result.type === "pending") return "unsupported";
      if (result.type === "rejected") {
        result.error.dispose();
        return "unsupported";
      }
      try { return vm.eq(result.value, vm.true) ? "passed" : "incorrect"; }
      finally { result.value.dispose(); }
    } finally { promise.dispose(); }
  } finally { vm.dispose(); }
}
