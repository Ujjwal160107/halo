import { stripTypeScriptTypes } from "node:module";
import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";

export type Simulation = "passed" | "incorrect" | "unsupported";

/** Run only the bundled exercise's API surface. No guest bindings to Node, disk or network. */
export async function simulateOrders(source: string): Promise<Simulation> {
  if (source.length > 40000) return "unsupported";
  const js = stripTypeScriptTypes(source).replace(/^\s*import\s+.*$/gm, "").replace(/\bexport\s+/g, "");
  const module = await newQuickJSWASMModuleFromVariant(variant);
  const vm = module.newContext();
  vm.runtime.setMemoryLimit(16 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  const deadline = Date.now() + 650;
  vm.runtime.setInterruptHandler(() => Date.now() > deadline);
  try {
    const script = `
      (async () => {
        const orders = Array.from({length: 100}, (_, i) => ({id: i + 1, customerId: (i * 7) % 13 + 1}));
        const customers = Array.from({length: 13}, (_, i) => ({id: i + 1, name: 'Buyer ' + (i + 1)}));
        let calls = 0;
        const db = {
          order: { async findMany({take = 100} = {}) {
            calls++;
            return orders.slice(0, take).map(o => ({...o}));
          }},
          customer: {
            async findUnique({where}) { calls++; return customers.find(c => c.id === where.id); },
            async findMany({where} = {}) {
              calls++;
              return customers.filter(c => !where || where.id.in.includes(c.id)).map(c => ({...c}));
            }
          }
        };
        const run = (function(db) { ${js}\n return getRecentOrders; })(db);
        for (const limit of [10, 100]) {
          calls = 0;
          const rows = await run(limit);
          if (calls !== 2 || !Array.isArray(rows) || rows.length !== limit) return false;
          for (let i = 0; i < limit; i++) {
            const o = orders[i], row = rows[i];
            if (row?.id !== o.id || row.customerId !== o.customerId || row.customer !== 'Buyer ' + o.customerId) return false;
          }
        }
        return true;
      })()`;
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
