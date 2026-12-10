// Minimal Telegram Bot API sender with a send queue (Telegram allows about 20 messages a minute per group).

export function createTelegram({ token, chatId, dryRun = false, gapMs = 3100 }) {
  let chain = Promise.resolve();

  async function post(text) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      const body = await res.json().catch(() => ({}));
      if (body.ok) return;
      const wait = body.parameters?.retry_after;
      if (res.status === 429 && wait) { await new Promise((r) => setTimeout(r, wait * 1000)); continue; }
      throw new Error(`Telegram ${res.status}: ${body.description || "send failed"}`);
    }
  }

  function send(text) {
    if (dryRun) {
      console.log(`\n--- telegram message (dry run) ---\n${text}`);
      return Promise.resolve();
    }
    chain = chain
      .then(() => post(text))
      .catch((err) => console.error(err.message))
      .then(() => new Promise((r) => setTimeout(r, gapMs)));
    return chain;
  }

  return { send, ready: !!(token && chatId) };
}
