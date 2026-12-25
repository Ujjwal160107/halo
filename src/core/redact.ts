const HIDDEN = "[hidden]";

/** Removes likely secrets from code before it leaves the machine. Errs towards hiding too much. */
export function redact(code: string): string {
  return code
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?(-----END [A-Z ]+-----|$)/g, HIDDEN)
    .replace(/\b([a-z][a-z+]*:\/\/)[^\s"'`/@]+@/gi, `$1${HIDDEN}@`)
    .replace(
      /((?:secret|token|passw(?:or)?d|api[_-]?key|apikey|private[_-]?key|credential)\w*["']?\s*[:=]\s*)(["'`])(?:(?!\2).)+\2/gi,
      `$1$2${HIDDEN}$2`,
    )
    .replace(/\b(sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}/g, HIDDEN)
    .replace(/(["'`])[A-Za-z0-9+/_=-]{32,}\1/g, `$1${HIDDEN}$1`);
}
