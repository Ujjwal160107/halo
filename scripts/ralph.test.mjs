import { test as vitest } from "vitest";
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
const test = vitest.skipIf(process.platform === "win32");

function fixture(t, scenario) {
  const cwd = mkdtempSync(join(tmpdir(), "halo-ralph-"));
  t.onTestFinished(() => rmSync(cwd, {recursive:true, force:true}));
  const env = { ...process.env, PATH: cwd + ":" + process.env.PATH, scenario, OPENAI_API_KEY:"", ANTHROPIC_API_KEY:"" };
  const cmd = (bin,...args) => execFileSync(bin,args,{cwd,env,encoding:"utf8",stdio:"pipe"});
  cpSync("ralph",join(cwd,"ralph"),{recursive:true});
  writeFileSync(join(cwd,"ralph/prd.json"),JSON.stringify(["A","B"].map(id=>({id,title:id,passes:false}))));
  cpSync("scripts/ralph.mjs",join(cwd,"runner.mjs"));
  writeFileSync(join(cwd,"npm"), '#!/bin/sh\n[ "$scenario" != fail ]\n',{mode:0o755});
  writeFileSync(join(cwd,"t3"), `#!/bin/sh
cat >/dev/null
case "$*" in
  *claudeAgent*)
    if [ "$scenario" = reject ] && ! grep -q retry src/core/x.ts; then
      echo '{"output":{"status":"changes","summary":"retry"}}'
      exit 0
    fi
    if [ "$scenario" = mutate ]; then echo altered >> test/x.test.ts; fi ;;
  *codex*)
    mkdir -p src/core test
    echo retry >> test/x.test.ts
    if [ -e src/core/x.ts ]; then echo retry >> src/core/x.ts; else echo first > src/core/x.ts; fi ;;
  *) exit 1 ;;
esac
echo '{"output":{"status":"ready","summary":"fixture"}}'
`,{mode:0o755});
  const git = (...args) => cmd("git",...args);
  git("init","-b","main");
  git("config","user.email","fixture@example.invalid");
  git("config","user.name","Fixture");
  git("config","commit.gpgsign","false");
  git("add","."); git("commit","-m","base");
  return { run: (...args) => cmd(process.execPath,"runner.mjs",...args), git,
    passed: () => JSON.parse(readFileSync(join(cwd,"ralph/prd.json"))).map(s=>s.passes) };
}
test("preview is read-only and a review rejection gets a fresh attempt", t=>{
  const f = fixture(t,"reject");
  f.run();
  assert.equal(f.git("branch","--show-current").trim(),"main");
  f.run("--run");
  assert.deepEqual(f.passed(),[true,false]);
  assert.equal(f.git("status","--porcelain"),"");
  f.run("--run");
  assert.deepEqual(f.passed(),[true,true]);
  assert.equal(f.git("rev-list","--count","main..HEAD").trim(),"2");
});
for(const scenario of ["fail","mutate"]) test("no commit on "+scenario,t=>{
  const f = fixture(t,scenario);
  assert.throws(()=>f.run("--run"),scenario==="fail"?/Attempt limit/:/unstaged/);
  assert.deepEqual(f.passed(),[false,false]);
  assert.equal(f.git("rev-parse","HEAD"),f.git("rev-parse","main"));
  assert.throws(()=>f.run("--run"),/clean checkout/);
});
