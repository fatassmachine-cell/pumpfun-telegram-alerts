// Tiny Monolith API client. No dependencies: uses the fetch built into Node 20+.
// Docs: https://ketos-theta.vercel.app/docs.html

import { readFileSync } from "node:fs";

/** Load KEY=value lines from .env into process.env (existing variables win). */
export function loadEnv(file = new URL("../.env", import.meta.url)) {
  let text = "";
  try { text = readFileSync(file, "utf8"); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

const HINTS = {
  401: "Check MONOLITH_KEY in .env. Get a free key at https://ketos-theta.vercel.app/monolith.html",
  402: "Your plan has run out. Renew it and the key works again at once.",
  403: "Your plan does not include this endpoint. See https://ketos-theta.vercel.app/monolith.html",
  429: "Too many requests. Slow down or raise your plan's limit.",
};

export class MonolithError extends Error {
  constructor(status, message, path) {
    super(`${status} on ${path}: ${message}${HINTS[status] ? ` (${HINTS[status]})` : ""}`);
    this.status = status;
  }
}

export function createClient({
  url = process.env.MONOLITH_URL || "https://gw.mantascan.app",
  key = process.env.MONOLITH_KEY || "",
  timeoutMs = 20_000,
} = {}) {
  const base = url.replace(/\/+$/, "");

  async function get(path, params = {}) {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));
    const full = `${base}${path}${qs.size ? `?${qs}` : ""}`;
    const res = await fetch(full, {
      headers: key ? { "x-api-key": key } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) throw new MonolithError(res.status, body?.error || text.slice(0, 200) || res.statusText, path);
    return body;
  }

  return { get, base };
}
