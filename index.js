// pumpfun-telegram-alerts: new pump.fun / PumpSwap coins that pass your filters, posted to Telegram.
// Data: Monolith /market/memecoins (sort=new) with server-side _min/_max filters.
// Run: node index.js            (sends to Telegram)
//      node index.js --dry-run  (prints the messages instead)

import { loadEnv, createClient } from "./lib/monolith.js";
import { createTelegram } from "./lib/telegram.js";

loadEnv();

const env = (k, d) => (process.env[k] === undefined || process.env[k] === "" ? d : process.env[k]);
// A filter set to an empty value in .env is off; one missing from .env uses the default.
const num = (k, d) => { const v = process.env[k] === undefined ? d : process.env[k].trim(); return v === "" || v == null ? null : Number(v); };

const cfg = {
  chains: env("CHAINS", "solana").split(",").map((s) => s.trim()).filter(Boolean),
  venues: env("VENUES", "pump,pumpswap"),
  pollSeconds: num("POLL_SECONDS", 10),
  maxAgeMin: num("MAX_AGE_MIN", 30),
  minMcap: num("MIN_MCAP", 10000),
  minLiquidity: num("MIN_LIQUIDITY", ""),
  minHolders: num("MIN_HOLDERS", 20),
  maxTop10: num("MAX_TOP10_PCT", 30),
  maxDev: num("MAX_DEV_PCT", 10),
  maxSnipers: num("MAX_SNIPER_PCT", 10),
  maxBundle: num("MAX_BUNDLE_PCT", 20),
  deepCheck: env("DEEP_CHECK", "0") === "1",
  skipHighRisk: env("SKIP_HIGH_RISK", "1") === "1",
  maxFirstRun: num("MAX_ALERTS_ON_START", 5),
  dryRun: process.argv.includes("--dry-run") || env("DRY_RUN", "0") === "1",
};

const api = createClient();
const tg = createTelegram({ token: env("TELEGRAM_BOT_TOKEN", ""), chatId: env("TELEGRAM_CHAT_ID", ""), dryRun: cfg.dryRun });
if (!cfg.dryRun && !tg.ready) {
  console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env, or run with --dry-run to print alerts instead.");
  process.exit(1);
}

// Query for one chain. Safety filters exist for Solana only; a coin whose safety is
// not known yet is left out by the server, and shows up on a later poll once it is.
function query(chain) {
  const q = { chain, sort: "new", limit: 50, age_max: cfg.maxAgeMin, mcap_min: cfg.minMcap, liquidity_min: cfg.minLiquidity };
  if (chain === "solana") {
    Object.assign(q, { venue: cfg.venues, holders_min: cfg.minHolders, top10_max: cfg.maxTop10, dev_max: cfg.maxDev, snipers_max: cfg.maxSnipers, bundle_max: cfg.maxBundle });
  }
  return api.get("/market/memecoins", q);
}

let deepAllowed = cfg.deepCheck;
async function deep(mint) {
  if (!deepAllowed) return null;
  try { return await api.get(`/market/security/solana/${mint}`); }
  catch (err) {
    if (err.status === 403) { deepAllowed = false; console.warn("DEEP_CHECK needs a plan with safety data; continuing without it."); }
    else console.warn(`security check failed for ${mint}: ${err.message}`);
    return null;
  }
}

// ---- message formatting (Telegram HTML)
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (v) => (v == null ? "n/a" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`);
const pct = (v) => (v == null ? "n/a" : `${v < 0.1 && v > 0 ? "<0.1" : v.toFixed(1)}%`);

export function formatAlert(c, report) {
  const s = c.safety || {};
  const age = c.createdAt ? `${Math.max(0, (Date.now() - c.createdAt) / 60000).toFixed(0)} min` : "n/a";
  const stage = c.graduated ? "graduated" : c.bondingProgress != null ? `curve ${(c.bondingProgress * 100).toFixed(0)}%` : "";
  const lines = [
    `<b>${esc(c.symbol)}</b> ${esc(c.name)}  |  ${esc(c.chain)} ${esc(c.dex || "")}${stage ? ` (${stage})` : ""}`,
    `MC ${usd(c.marketCap)}  Liq ${usd(c.liquidityUsd)}  Vol 1h ${usd(c.volume1h)}  Age ${age}`,
  ];
  if (c.chain === "solana") {
    lines.push(`Holders ${s.holders ?? "n/a"}  Top10 ${pct(s.top10Pct)}  Dev ${pct(s.devHoldPct)}  Snipers ${pct(s.sniperHoldPct)}  Bundles ${pct(s.bundleHoldPct)}`);
    const auth = [s.mintRevoked === false && "mint authority active", s.freezeRevoked === false && "freeze authority active"].filter(Boolean);
    if (auth.length) lines.push(`Warning: ${auth.join(", ")}`);
  }
  if (report) {
    lines.push(`Risk <b>${esc(report.risk)}</b>${report.flags?.length ? ": " + report.flags.filter((f) => f.level !== "info").map((f) => esc(f.text)).join("; ") : ""}`);
  }
  lines.push(`<code>${esc(c.address)}</code>`);
  const links = [`<a href="${esc(c.url)}">explorer</a>`];
  if (c.chain === "solana" && (c.dex === "pump" || /pump$/.test(c.address))) links.push(`<a href="https://pump.fun/coin/${esc(c.address)}">pump.fun</a>`);
  links.push(`<a href="https://dexscreener.com/${esc(c.chain)}/${esc(c.address)}">chart</a>`);
  lines.push(links.join("  "));
  return lines.join("\n");
}

// ---- loop
const seen = new Set();
let firstRun = true;

async function tick() {
  for (const chain of cfg.chains) {
    let coins;
    try { coins = await query(chain); }
    catch (err) { console.error(`[${new Date().toISOString()}] ${chain}: ${err.message}`); if (err.status === 401) process.exit(1); continue; }

    let fresh = coins.filter((c) => !seen.has(`${chain}:${c.address}`));
    for (const c of fresh) seen.add(`${chain}:${c.address}`);
    if (firstRun && fresh.length > cfg.maxFirstRun) fresh = fresh.slice(0, cfg.maxFirstRun);   // newest first

    for (const c of fresh.reverse()) {
      const report = chain === "solana" ? await deep(c.address) : null;
      if (report && cfg.skipHighRisk && report.risk === "high") {
        console.log(`skip ${c.symbol} ${c.address}: risk high`);
        continue;
      }
      await tg.send(formatAlert(c, report));
    }
  }
  firstRun = false;
  if (seen.size > 20_000) { const keep = [...seen].slice(-5_000); seen.clear(); keep.forEach((k) => seen.add(k)); }
}

console.log(`Watching ${cfg.chains.join(", ")} via ${api.base} every ${cfg.pollSeconds}s${cfg.dryRun ? " (dry run: printing, not sending)" : ""}`);
const active = [["age<=", cfg.maxAgeMin, "m"], ["mcap>=$", cfg.minMcap, ""], ["liq>=$", cfg.minLiquidity, ""], ["holders>=", cfg.minHolders, ""], ["top10<=", cfg.maxTop10, "%"], ["dev<=", cfg.maxDev, "%"], ["snipers<=", cfg.maxSnipers, "%"], ["bundles<=", cfg.maxBundle, "%"]]
  .filter(([, v]) => v != null).map(([k, v, u]) => `${k}${v}${u}`);
console.log(`Filters: ${active.join(" ") || "none"}${cfg.deepCheck ? " +deep check" : ""}`);

for (;;) {
  await tick();
  await new Promise((r) => setTimeout(r, cfg.pollSeconds * 1000));
}
