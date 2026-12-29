import * as vscode from "vscode";
import { TopicStudy, type TopicContext } from "../app/topic-study";
import { Companion } from "../app/companion";
import { LessonWriter } from "../app/lesson-writer";
import { LiveLessons, type SavedWords, type WordStore } from "../app/live-lessons";
import { LiveWriter } from "../app/live-writer";
import { Mentor } from "../app/mentor";
import { Session, type Host, type Settings, type Store } from "../app/session";
import { regionsOf, type AgentTurn } from "../core/agent-turn";
import type { Finding } from "../core/concept";
import type { Progress } from "../core/progress";
import { exerciseFor } from "../core/exercises";
import { detect } from "../core/registry";
import type { SavedLesson } from "../core/saved-lesson";
import type { ChatSource, ChatView, FromView, ViewState } from "../shared/view";
import { realpath } from "node:fs/promises";
import { confirmForgetTopics } from "./forget-topics";
import { LiveChats } from "./live-chats";
import { TerminalSessions } from "./terminal";
import { Access } from "./access";
import { askForKey, FREE_NOTICE, TopicConsent } from "./key-prompt";
import { AgentLink, inside } from "./claude";
import { Highlights } from "./highlights";
import { Panel, unread } from "./panel";
import { recordingSupported, startRecording } from "./recorder";
import { TopicPicker, type ChatFocus } from "./topic-picker";
import { verifyExercise } from "./simulator";
import { Sandbox } from "./sandbox";

const SOURCE_GLOB = "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}";
const SCHEMA_GLOB = "**/*.prisma";
const SOURCE = /\.([mc]?[jt]s|[jt]sx)$/;
/** Lessons about an agent's work are not tied to our parser, so they cover more languages. */
const CODE = /\.([mc]?[jt]sx?|vue|svelte|py|go|rs|java|kt|rb|php|cs|c|cc|cpp|h|hpp|swift|dart|scala|ex|sql|prisma|graphql)$/;
const IGNORED = /(^|\/)(node_modules|dist|build|out|coverage|vendor|\.[^/]+)\/|\.d\.[mc]?ts$|\.min\.js$|\.(test|spec)\.\w+$/;
const MAX_BYTES = 300_000;

/** Returned for tests that run inside VS Code. */
export interface HaloApi {
  state(): ViewState | undefined;
  send(message: FromView): Promise<void>;
  /** Connects without the dialog, which a test cannot click. */
  connectClaude(): Promise<void>;
  connectCodex(): Promise<void>;
}

/** After these the lesson listens or speaks, and there is one microphone. */
const USES_LESSON_VOICE: ReadonlySet<FromView["type"]> = new Set<FromView["type"]>(["mic", "hear", "answer", "reveal"]);

export async function activate(context: vscode.ExtensionContext): Promise<HaloApi> {
  const access = new Access(context.secrets, context.globalState);
  await access.load();
  let latest: ViewState | undefined;

  const settings = (): Settings => {
    const config = vscode.workspace.getConfiguration("halo");
    return {
      language: config.get("language", "hinglish"),
      speakReplies: config.get("speakReplies", true),
      hasKey: access.ready,
      trusted: vscode.workspace.isTrusted,
      visible: panel.visible,
    };
  };

  const highlights = new Highlights();
  const exampleDir = vscode.Uri.joinPath(context.globalStorageUri, "chai-store/src/services");
  const sandbox = new Sandbox(vscode.Uri.joinPath(context.globalStorageUri, "sandbox"));
  let chat: ChatView | undefined;
  let study: TopicStudy | undefined;
  let topicAudio = false;
  let requestedSource: ChatSource | undefined;
  const panel = new Panel(context.extensionUri, (message) => void handle(message), visibility);
  const terminals = new TerminalSessions();
  let claudeOn = false;
  let codexOn = false;
  const consent = new TopicConsent(context.workspaceState);
  let activeTerminal = !!vscode.window.activeTerminal;
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  status.command = "halo.open";

  const host: Host = {
    render(state) {
      draw({ ...state, chat, freeAccess: access.free, recordingSupported: recordingSupported() });
      const { count, label } = unread(state);
      status.text = count === 0 ? "Halo" : `Halo: ${label}`;
      status.tooltip = "Open Halo";
      status.show();
    },
    level: (level) => panel.send({ type: "level", level }),
    play: (audio) => {
      // It would be recorded.
      if (study?.view.mic) return;
      study?.stop();
      topicAudio = false;
      panel.send({ type: "play", audio });
    },
    silence: () => {
      study?.stop();
      topicAudio = false;
      panel.send({ type: "stop" });
    },
    highlight: (finding, notes) => highlights.show(finding && uriOf(finding), finding, notes),
    openSandbox: (finding) => sandbox.start(finding, uriOf(finding)),
    verifyPractice: (finding, source) => {
      const exercise = exerciseFor(finding, (file) => nameOf(vscode.Uri.joinPath(exampleDir, file)));
      return exercise && { exercise, result: verifyExercise(exercise, source) };
    },
    record: startRecording,
  };

  /** VS Code can return an older value for a moment after a save, so the newest is kept until that settles. */
  let unsettled: Progress | undefined;
  const store: Store & WordStore = {
    topics: () => context.workspaceState.get("learnedTopics"),
    saveTopics: (topics) => context.workspaceState.update("learnedTopics", topics),
    progress: () => unsettled ?? context.globalState.get<Progress>("progress", {}),
    saveProgress: (progress) => {
      unsettled = progress;
      const settle = () => { if (unsettled === progress) unsettled = undefined; };
      void context.globalState.update("progress", progress).then(() => setTimeout(settle, 1000));
    },
    finished: () => context.workspaceState.get<string[]>("finished", []),
    // Old lessons rarely come back; keep the list from growing for ever.
    saveFinished: (ids) => void context.workspaceState.update("finished", ids.slice(-500)),
    written: () => context.workspaceState.get<SavedLesson[]>("written", []),
    saveWritten: (lessons) => void context.workspaceState.update("written", lessons),
    words: () => context.workspaceState.get<SavedWords[]>("words", []),
    saveWords: (words) => void context.workspaceState.update("words", words),
  };

  /** For what the learner asks for. */
  const sarvam = () => access.client();
  /** For what Halo starts by itself. */
  const automatic = () => (vscode.workspace.isTrusted ? access.client() : undefined);
  // Read before any event can save over it.
  const leftOver = store.written();
  const session = new Session(host, new Mentor(sarvam), store, settings(), new LiveLessons(new LiveWriter(automatic), store));
  const companion = new Companion(session, new LessonWriter(automatic));
  const project = vscode.workspace.workspaceFolders?.[0]?.uri;
  function publishChat(state: ChatView) {
    chat = state.status === "ready" && study ? { ...state, study: study.view } : state;
    if (latest) draw({ ...latest, chat });
  }

  /** Everything that ends a topic, such as a new language or a removed key, is followed by a redraw. */
  function draw(state: ViewState) {
    study?.closeStaleMic();
    latest = state;
    panel.render(state);
  }

  /** The study goes first, so closing its microphone draws nothing. */
  function dropStudy() {
    const old = study;
    study = undefined;
    old?.closeMic();
  }

  function clearStudy() {
    dropStudy();
    if (topicAudio) host.silence();
  }

  function startStudy(topic: TopicContext) {
    const current = () => study?.context === topic && panel.visible && vscode.workspace.isTrusted &&
      access.ready && session.language === topic.language && (!topic.conversation || consent.enabled) &&
      (!topic.id.startsWith("claude/") || claudeOn);
    const auto = () => !!latest?.speakReplies && latest.activity === "idle";
    study = new TopicStudy(topic, (allowed) => access.client(allowed), current, () => {
      if (current() && chat) publishChat(chat);
    }, clip => {
      if (latest?.activity !== "idle") return;
      topicAudio = true;
      panel.send({ type: "play", ...clip });
    }, auto, host);
    if (chat) publishChat(chat);
    if (auto()) void study.listen(0);
  }

  const picker = project?.scheme === "file"
    ? new TopicPicker(project.fsPath, () => claudeOn,
      allowed => access.client(() => panel.visible && vscode.workspace.isTrusted && allowed()),
      () => session.language, state => {
        if (state.status !== "ready" || !state.answer || study?.context.id !== state.selected ||
            study.context.topic !== state.topic || study.context.line.text !== state.answer) clearStudy();
        publishChat(state);
      }, undefined, () => consent.enabled && panel.visible && access.ready)
    : undefined;
  const live = project && picker ? new LiveChats(project.fsPath, () => void refreshChats(undefined, true)) : undefined;
  async function offerTopics() {
    if (picker && await consent.ask(access.ready) && panel.visible) await refreshChats(undefined, true);
  }

  function visibility() {
    // Also draws the panel again: a recall can become due while it is closed.
    session.configure({ visible: panel.visible });
    if (!panel.visible) {
      // An open explanation stays for when they come back. Nothing is sent while the panel is hidden.
      if (!study) {
        picker?.resetDiscovery();
        chat = undefined;
      }
      return live?.dispose();
    }
    if (vscode.workspace.isTrusted) live?.start(claudeOn);
    if (study && chat) publishChat(chat);
    void offerTopics();
    void refreshChats(requestedSource, !!study && !requestedSource);
  }

  function link(source: ChatSource) {
    if (!project || project.scheme !== "file") return;
    return new AgentLink(vscode.Uri.joinPath(context.globalStorageUri, source + "-events").fsPath, project.fsPath, {
      session: (id, pid) => {
        void terminals.observe(source, id, pid, vscode.window.terminals.map(t => t.processId))
          .then(() => live?.changed(), () => undefined);
      },
      working: () => companion.working(),
      idle: () => companion.idle(),
      finished: async (message, written) => {
        live?.changed();
        const changes = await changesIn(project, written);
        if (source === "claude" ? claudeOn : codexOn) await companion.finished({ message, changes });
      },
    }, source === "codex");
  }
  const claude = link("claude");
  const codex = link("codex");

  let refreshId = 0;
  async function refreshChats(only?: ChatSource, background = false) {
    if (background && !panel.visible) return;
    const request = ++refreshId;
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    let focus: ChatFocus | undefined;
    if (tab?.input instanceof vscode.TabInputWebview) {
      const type = tab.input.viewType;
      if (/claude/i.test(type)) focus = { source: "claude", title: tab.label };
      else if (/openai|codex|chatgpt/i.test(type)) focus = { source: "codex", title: tab.label };
    }
    const terminal = vscode.window.activeTerminal;
    if (terminal && (activeTerminal || !focus)) {
      const pid = await terminal.processId;
      const match = pid && await terminals.lookup(pid);
      if (match && terminal === vscode.window.activeTerminal && (match.source === "claude" ? claudeOn : codexOn)) {
        focus = { source: match.source, session: match.id, title: "" };
      }
    }
    if (request !== refreshId || !panel.visible) return;
    return picker?.refresh(vscode.workspace.isTrusted, focus, only, background);
  }

  async function openChats(source: ChatSource) {
    if (!picker) return void vscode.window.showInformationMessage("Halo: open a local project first.");
    if (source === "claude" && !claudeOn) {
      return void vscode.window.showInformationMessage("Halo: connect Claude Code first.");
    }
    requestedSource = source;
    try {
      const visible = panel.visible;
      await vscode.commands.executeCommand(`${Panel.id}.focus`);
      if (visible) await refreshChats(source);
    } finally { requestedSource = undefined; }
  }

  const isProjectFile = (uri: vscode.Uri) => !IGNORED.test(vscode.workspace.asRelativePath(uri));
  let schema: Promise<string | undefined> | undefined;
  /** The Prisma schema, kept until it changes. With several, Halo cannot tell which one a query uses. */
  const projectSchema = () => (schema ??= (async () => {
    const files = (await vscode.workspace.findFiles(SCHEMA_GLOB)).filter(isProjectFile);
    return files.length === 1 ? new TextDecoder().decode(await vscode.workspace.fs.readFile(files[0]!)) : undefined;
  })().catch(() => undefined));

  /** Files read so far. A schema change can add or settle lessons in any of them. */
  const seen = new Map<string, vscode.Uri>();
  const schemaChanged = (changed: vscode.Uri) => {
    if (!isProjectFile(changed)) return;
    schema = undefined;
    for (const uri of seen.values()) lookSoon(uri);
  };

  async function look(uri: vscode.Uri): Promise<boolean> {
    if (!SOURCE.test(uri.path) || sandbox.contains(uri)) return false;
    // The bundled example lives under ~/.config on Linux. Keep ignoring hidden folders elsewhere.
    if (!isProjectFile(uri) && !inside(exampleDir.fsPath, uri.fsPath)) return false;
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      if (bytes.byteLength > MAX_BYTES) return false;
      const source = new TextDecoder().decode(bytes);
      const inProject = vscode.workspace.getWorkspaceFolder(uri);
      if (inProject) seen.set(nameOf(uri), uri);
      const prisma = inProject && (await projectSchema());
      const findings = detect(source, nameOf(uri), prisma);
      if (!findings) return false;
      session.fileChanged(nameOf(uri), source, findings, prisma);
      return true;
    } catch {
      return false; // Deleted between the event and the read.
    }
  }

  /** Reads each file as it is now: the agent may have changed its own work since. */
  async function changesIn(root: vscode.Uri, written: Map<string, string[]>): Promise<AgentTurn["changes"]> {
    const changes = await Promise.all(
      [...written].map(async ([path, texts]) => {
        const uri = vscode.Uri.file(path);
        if (!inside(root.fsPath, path) || !CODE.test(path) || IGNORED.test(vscode.workspace.asRelativePath(uri))) return undefined;
        const canonical = await realpath(path).catch(() => undefined);
        if (!canonical || !inside(root.fsPath, canonical) || IGNORED.test(vscode.workspace.asRelativePath(vscode.Uri.file(canonical)))) return undefined;
        const bytes = await vscode.workspace.fs.readFile(uri).then((b) => b, () => undefined);
        if (!bytes || bytes.byteLength > MAX_BYTES) return undefined;
        const source = new TextDecoder().decode(bytes);
        return { file: nameOf(uri), source, regions: regionsOf(source, texts) };
      }),
    );
    return changes.filter((change) => change !== undefined && change.regions.length > 0) as AgentTurn["changes"];
  }

  async function showCode(): Promise<void> {
    const lesson = latest?.lesson;
    if (!lesson || lesson.sample) return;
    const at = new vscode.Position(lesson.line - 1, 0);
    const uri = vscode.Uri.parse(lesson.file);
    await vscode.window
      .showTextDocument(uri, { selection: new vscode.Range(at, at), preserveFocus: true })
      .then(undefined, () => void vscode.window.showWarningMessage(`Halo could not open ${uri.path.split("/").at(-1)}. It may have been moved or deleted.`));
  }

  async function handle(message: FromView): Promise<void> {
    if (USES_LESSON_VOICE.has(message.type)) study?.closeMic();
    const config = vscode.workspace.getConfiguration("halo");
    switch (message.type) {
      case "refreshChats": return refreshChats();
      case "selectChat":
        if (panel.visible && vscode.workspace.isTrusted) {
          refreshId++;
          await picker?.select(message.id);
        }
        return;
      case "explainTopic":
        if (panel.visible && vscode.workspace.isTrusted) {
          const topic = await picker?.explain(message.id, message.topic);
          if (topic && chat?.status === "ready" && chat.selected === topic.id && chat.answer === topic.line.text) startStudy(topic);
        }
        return;
      case "pickQuiz": {
        const saved = session.reviews.pick(message, study);
        session.render();
        return saved.catch(topicsProblem);
      }
      case "quizTopic":
      case "askTopic":
      case "hearTopic":
      case "stopTopic":
      case "micTopic":
        if (!study || study.context.id !== message.id || study.context.topic !== message.topic) return;
        if (message.type === "quizTopic") return study.request();
        if (message.type === "stopTopic") {
          study.closeMic();
          return session.silence();
        }
        if (message.type === "micTopic") {
          if (!study.view.mic) {
            if (latest?.activity !== "idle") return;
            session.silence();
          }
          return study.toggleMic();
        }
        if (message.type === "askTopic" && typeof message.text === "string" && message.text.trim()) {
          if (topicAudio || study.view.loadingVoice !== undefined) session.silence();
          return study.request(message.text);
        }
        if (message.type === "hearTopic" && latest?.activity === "idle") {
          if (study.view.loadingVoice !== message.index) session.silence();
          return study.listen(message.index);
        }
        return;
      case "clipPlaying": return study?.clipPlaying(message.voice, message.part);
      case "voiceStopped": return study?.voiceStopped(message.voice);
      case "answer": return session.submit(message.text);
      case "reveal": return session.reveal();
      case "hear":
        if (topicAudio || study?.view.loadingVoice !== undefined) session.silence();
        return session.hear();
      case "mic": return session.toggleMic();
      case "code": return showCode();
      case "sandbox": return session.openSandbox();
      case "next":
        if (message.id !== latest?.lesson?.id) return;
        session.next();
        return showCode();
      case "recall": return session.startRecall();
      case "language": return config.update("language", message.language, vscode.ConfigurationTarget.Global);
      case "speakReplies":
        // Muting ends the voice at once. Saving the setting takes a moment.
        session.configure({ speakReplies: message.on });
        return config.update("speakReplies", message.on, vscode.ConfigurationTarget.Global);
      case "addKey": return access.free === "offered" ? startFree() : void vscode.commands.executeCommand("halo.setApiKey");
      case "openFolder": return void vscode.commands.executeCommand("vscode.openFolder");
      case "enableTopics": return void vscode.commands.executeCommand("halo.enableDynamicTopics");
      case "connect": return void vscode.commands.executeCommand("halo.connectClaude");
      case "connectCodex": return void vscode.commands.executeCommand("halo.connectCodex");
      case "example": return void vscode.commands.executeCommand("halo.openExample");
      case "raceExample": return void vscode.commands.executeCommand("halo.openRaceExample");
    }
  }

  const pending = new Map<string, NodeJS.Timeout>();
  /** Agents write a file several times in a row; wait for it to settle. */
  const lookSoon = (uri: vscode.Uri) => {
    const key = uri.toString();
    clearTimeout(pending.get(key));
    pending.set(key, setTimeout(() => (pending.delete(key), void look(uri)), 600));
  };

  /**
   * An agent often creates a folder and writes into it at once. On Linux the
   * folder is reported but those first files are not, so look inside.
   */
  async function lookInside(uri: vscode.Uri): Promise<void> {
    if (IGNORED.test(vscode.workspace.asRelativePath(uri) + "/")) return;
    const stat = await vscode.workspace.fs.stat(uri).then((s) => s, () => undefined);
    if (stat?.type !== vscode.FileType.Directory) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
    for (const file of await vscode.workspace.findFiles(new vscode.RelativePattern(uri, SOURCE_GLOB), undefined, 200)) lookSoon(file);
    for (const file of await vscode.workspace.findFiles(new vscode.RelativePattern(uri, SCHEMA_GLOB))) schemaChanged(file);
  }

  const watcher = vscode.workspace.createFileSystemWatcher(SOURCE_GLOB);
  const schemas = vscode.workspace.createFileSystemWatcher(SCHEMA_GLOB);
  const folders = vscode.workspace.createFileSystemWatcher("**/*", false, true, true);
  async function openExample(first: string, related: string[] = []) {
    const source = vscode.Uri.joinPath(context.extensionUri, "examples/chai-store/src/services");
    const target = exampleDir;
    await vscode.workspace.fs.createDirectory(target);
    const files = await Promise.all([first, ...related].map(async name => {
      const file = vscode.Uri.joinPath(target, name);
      await vscode.workspace.fs.copy(vscode.Uri.joinPath(source, name), file, { overwrite: true });
      return file;
    }));
    // Retrying this example leaves the other exercise and its progress alone.
    store.saveFinished(store.finished().filter(id => !files.some(file => id.includes(nameOf(file)))));
    await vscode.window.showTextDocument(files[0]!, { preview: false });
    await look(files[0]!);
    session.focusFile(nameOf(files[0]!));
    for (const file of files.slice(1)) await look(file);
    await vscode.commands.executeCommand(`${Panel.id}.focus`);
  }

  const command = (name: string, run: () => unknown) => vscode.commands.registerCommand(name, run);

  context.subscriptions.push(
    highlights,
    status,
    watcher,
    { dispose: () => (pending.forEach(clearTimeout), session.dispose(), dropStudy(), claude?.dispose(), codex?.dispose(), live?.dispose()) },
    watcher.onDidChange(lookSoon),
    watcher.onDidCreate(lookSoon),
    schemas,
    schemas.onDidChange(schemaChanged),
    schemas.onDidCreate(schemaChanged),
    schemas.onDidDelete(schemaChanged),
    folders,
    folders.onDidCreate((uri) => void lookInside(uri)),
    vscode.window.registerWebviewViewProvider(Panel.id, panel, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      session.configure({ trusted: true });
      void restoreConnections();
    }),
    vscode.window.onDidChangeActiveTerminal(() => { activeTerminal = true; live?.changed(); }),
    vscode.window.onDidCloseTerminal(t => void t.processId.then(pid => { if (pid) terminals.forget(pid); })),
    vscode.window.tabGroups.onDidChangeTabs(event => {
      if ([...event.changed, ...event.opened].some(tab => tab.isActive) || event.closed.length) { activeTerminal = false; live?.changed(); }
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => highlights.refresh()),
    vscode.workspace.onDidSaveTextDocument((document) => {
      const finding = sandbox.findingFor(document.uri);
      if (finding) session.sandboxSaved(finding, document.getText());
      // Files outside the workspace, such as the example, have no watcher.
      else if (!vscode.workspace.getWorkspaceFolder(document.uri)) lookSoon(document.uri);
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("halo.language")) {
        clearStudy();
        picker?.resetDiscovery();
        chat = undefined;
        if (panel.visible) void refreshChats();
      }
      if (event.affectsConfiguration("halo")) session.configure(settings());
    }),
    context.secrets.onDidChange(async (event) => {
      if (!access.isKey(event.key)) return;
      await access.load();
      accessChanged();
    }),

    command("halo.open", async () => {
      await vscode.commands.executeCommand(`${Panel.id}.focus`);
      if (latest?.lesson) await showCode();
    }),
    command("halo.scanFile", async () => {
      const uri = vscode.window.activeTextEditor?.document.uri;
      if (!uri) return void vscode.window.showInformationMessage("Halo: open a JavaScript or TypeScript file first.");
      await vscode.window.activeTextEditor?.document.save();
      const read = await look(uri);
      if (session.focusFile(nameOf(uri))) return vscode.commands.executeCommand(`${Panel.id}.focus`);
      void vscode.window.showInformationMessage(
        read ? "Halo: nothing new to teach in this file." : "Halo: I can read JavaScript and TypeScript for now. If this is one, look for unfinished code.",
      );
    }),
    command("halo.openExample", () => openExample("orders.ts", ["customers.ts", "payments.ts", "delivery.ts"])),
    command("halo.openRaceExample", () => openExample("stock.ts")),
    command("halo.learnFromCodex", () => openChats("codex")),
    command("halo.learnFromChat", () => openChats("claude")),
    command("halo.forgetChatTopics", async () => {
      if (!await confirmForgetTopics(session.language)) return;
      await session.reviews.forget().then(() => session.render(), topicsProblem);
    }),
    command("halo.enableDynamicTopics", async () => {
      if (!picker || !vscode.workspace.isTrusted) return void vscode.window.showInformationMessage("Open a trusted local project first.");
      const enabled = await consent.ask(access.ready, true);
      if (enabled && !access.ready) await vscode.commands.executeCommand("halo.setApiKey");
      if (panel.visible) await refreshChats();
      else if (enabled && access.ready) await vscode.commands.executeCommand(Panel.id + ".focus");
    }),
    command("halo.disableDynamicTopics", async () => {
      clearStudy();
      picker?.resetDiscovery();
      await consent.disable();
      if (panel.visible) await refreshChats();
    }),
    command("halo.connectCodex", async () => {
      if (!codex || !vscode.workspace.isTrusted) return void vscode.window.showInformationMessage("Open a trusted local project first.");
      const agreed = await askToConnect(
        "Connect Codex in this project?",
        "Halo adds SessionStart, PostToolUse and Stop to .codex/hooks.json. Review them with /hooks in Codex before use.",
        "With a Sarvam key or free access, the final message and matched code changes go to Sarvam.",
      );
      if (agreed) await connectCodex();
    }),
    command("halo.disconnectCodex", async () => {
      await codex?.disconnect().then(() => {
        codexOn = false;
        companion.connected(claudeOn);
        visibility();
      }, settingsProblem);
    }),
    command("halo.connectClaude", async () => {
      if (!vscode.workspace.isTrusted) return void vscode.window.showInformationMessage("Open a trusted local project first.");
      if (!claude) return void vscode.window.showInformationMessage("Halo: open a project folder first.");
      const agreed = await askToConnect(
        "Connect Halo to Claude Code in this project?",
        "Halo adds three hooks to .claude/settings.local.json, so it knows what Claude changed and when it is done. You can disconnect at any time.",
        "Halo looks for topics locally in recent project chats. Dynamic topic extraction is a separate opt-in.\n\n" +
          "With a Sarvam key or free access, Claude's closing message and the code it changed are sent to Sarvam to write a lesson. Likely secrets are removed first.",
      );
      if (agreed) await connectClaude();
    }),
    command("halo.disconnectClaude", async () => {
      await claude?.disconnect().then(() => {
        claudeOn = false;
        companion.connected(codexOn);
        visibility();
      }, settingsProblem);
    }),
    command("halo.setApiKey", async () => {
      const key = await askForKey();
      if (!key) return;
      await access.saveKey(key);
      await offerTopics();
    }),
    command("halo.removeApiKey", access.removeKey),
    command("halo.startFree", async () => {
      if (access.free === "offered") return startFree();
      void vscode.window.showInformationMessage(access.free === "on" ? "Halo: free access is already on." : "Halo: you are using your own Sarvam key.");
    }),
    command("halo.stopFree", async () => {
      await access.stopFree();
      accessChanged();
    }),
  );

  function accessChanged() {
    clearStudy();
    picker?.resetDiscovery();
    session.configure(settings());
    if (panel.visible) void refreshChats();
  }

  /** The dialog before this has said what is sent, so topics need no question of their own. */
  async function useFree() {
    await access.agreeToFree();
    await consent.agree();
    accessChanged();
  }

  async function startFree() {
    const answer = await vscode.window.showInformationMessage("Start learning with Halo for free?", { modal: true, detail: FREE_NOTICE }, "Start", "Use My Own Key");
    if (answer === "Start") await useFree();
    else if (answer) await vscode.commands.executeCommand("halo.setApiKey");
  }

  /** One dialog, because a new learner would otherwise answer two in a row. */
  async function askToConnect(question: string, hooks: string, sharing: string): Promise<boolean> {
    const offered = access.free === "offered";
    const answer = await vscode.window.showInformationMessage(question, { modal: true, detail: `${hooks}\n\n${offered ? FREE_NOTICE : sharing}` }, "Connect");
    if (answer !== "Connect") return false;
    if (offered) await useFree();
    return true;
  }

  async function connectClaude(): Promise<void> {
    await claude?.connect().then(() => {
      claudeOn = true;
      companion.connected(true);
      visibility();
    }, settingsProblem);
  }

  async function connectCodex(): Promise<void> {
    await codex?.connect().then(() => {
      codexOn = true;
      companion.connected(true);
      visibility();
    }, settingsProblem);
  }

  /** Lessons about an agent's work are paid for once, so they outlive the window. */
  async function restoreWritten() {
    const read = (uri: vscode.Uri) => vscode.workspace.fs.readFile(uri).then((bytes) => new TextDecoder().decode(bytes), () => undefined);
    if (leftOver.length > 0) session.restore(await Promise.all(leftOver.map(async (saved) => ({ saved, source: await read(uriOf(saved)) }))));
  }

  async function restoreConnections() {
    if (!vscode.workspace.isTrusted) return;
    claudeOn = !!await claude?.connected().catch(() => false);
    codexOn = !!await codex?.connected().catch(() => false);
    companion.connected(claudeOn || codexOn);
    if (claudeOn) await claude!.listen();
    if (codexOn) await codex!.listen();
    visibility();
  }

  session.render();
  await restoreConnections();
  await restoreWritten();
  if (vscode.window.activeTextEditor) void look(vscode.window.activeTextEditor.document.uri);
  return { state: () => latest, send: handle, connectClaude, connectCodex };
}

const settingsProblem = (error: Error) =>
  void vscode.window.showErrorMessage(`Halo could not update the project hooks: ${error.message}`);

const topicsProblem = (error: Error) =>
  void vscode.window.showErrorMessage(`Halo could not update your saved topics: ${error.message}`);

/** Findings are keyed by the full address, so two files with one name never mix. */
const nameOf = (uri: vscode.Uri) => uri.toString();
const uriOf = (finding: Pick<Finding, "file">) => vscode.Uri.parse(finding.file);
