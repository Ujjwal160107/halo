/** The parts of Claude Code's hook contract Halo relies on. No VS Code, no disk. */

export type HookEvent = { session: string; cwd: string } & (
  | { kind: "edit"; file: string; written: string }
  | { kind: "stop"; message: string }
);

export function parseEvent(json: string): HookEvent | undefined {
  let event: any;
  try {
    event = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof event?.session_id !== "string" || typeof event.cwd !== "string") return undefined;
  const base = { session: event.session_id, cwd: event.cwd };
  if (event.hook_event_name === "Stop") return { ...base, kind: "stop", message: String(event.last_assistant_message ?? "") };
  const { file_path: file, content, new_string } = event.tool_input ?? {};
  const written = content ?? new_string;
  if (event.hook_event_name !== "PostToolUse" || typeof file !== "string" || typeof written !== "string") return undefined;
  return { ...base, kind: "edit", file, written };
}

/**
 * Saves the event where Halo can read it. Prints nothing and always succeeds,
 * so it can never interrupt Claude, even after Halo is uninstalled.
 */
export function hookCommand(inbox: string): string {
  const dir = `'${inbox.replace(/\\/g, "/").replace(/'/g, `'\\''`)}'`;
  return `d=${dir}; [ -d "$d" ] || exit 0; umask 077; f="$d/$(date +%s)-$$"; cat > "$f.tmp" && mv "$f.tmp" "$f.json"; exit 0`;
}

/** Throws when the settings are not valid JSON: better to stop than to overwrite them. */
export function addHooks(settings: string, command: string): string {
  const { rest, hooks } = split(settings, command);
  const entry = { type: "command", command, timeout: 5 };
  hooks.PostToolUse = [...(hooks.PostToolUse ?? []), { matcher: "Write|Edit", hooks: [entry] }];
  hooks.Stop = [...(hooks.Stop ?? []), { hooks: [entry] }];
  return write({ ...rest, hooks });
}

export function removeHooks(settings: string, command: string): string {
  const { rest, hooks } = split(settings, command);
  return write(Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest);
}

export const hasHooks = (settings: string, command: string): boolean => settings.includes(JSON.stringify(command));

/** The settings with Halo's own entries taken out and everyone else's untouched. */
function split(settings: string, command: string): { rest: Record<string, unknown>; hooks: Record<string, any[]> } {
  const { hooks = {}, ...rest } = JSON.parse(settings.trim() || "{}");
  const others: Record<string, any[]> = {};
  for (const [event, groups] of Object.entries<any[]>(hooks)) {
    const kept = groups
      .map((group) => ({ ...group, hooks: group.hooks?.filter((hook: any) => hook.command !== command) }))
      .filter((group) => group.hooks?.length !== 0);
    if (kept.length > 0) others[event] = kept;
  }
  return { rest, hooks: others };
}

const write = (settings: unknown) => JSON.stringify(settings, null, 2) + "\n";
