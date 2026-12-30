// Shared client and the eight promise checks. Node built-ins only.

const TIMEOUT_MS = 8000; // a call with no answer by then counts as failed
const LIMIT_MS = 5000; // promise "quick"
const LIMIT_CHARS = 2500; // promise "small"
const OUTLINE_CHARS = 6000; // promise "outline"

const DATE_RE = /\d{4}-\d{2}-\d{2}/;
const URL_RE = /https?:\/\/[^\s)"]+/;
const LINE_ID_RE = /Line id:\s*(\S+)/;
const QUOTE_RE = /"([^"\n]+)"/;

const squash = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
const preview = (s, n = 110) => (s.length > n ? `${s.slice(0, n)}...` : s).replace(/\n/g, " | ");

function parseRpc(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    // Some servers answer with a server-sent event: take the data line.
  }
  const line = raw.split("\n").find((l) => l.startsWith("data:"));
  if (!line) return null;
  try {
    return JSON.parse(line.slice(5));
  } catch {
    return null;
  }
}

// Talks JSON-RPC over HTTP to one MCP endpoint, e.g. http://localhost:4747/mcp
export function makeClient(url) {
  let nextId = 1;

  async function rpc(method, params) {
    const started = performance.now();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const raw = await res.text();
      const ms = performance.now() - started;
      if (!res.ok) return { ms, error: `HTTP ${res.status}` };
      const msg = parseRpc(raw);
      if (!msg) return { ms, error: "answer was not JSON-RPC" };
      if (msg.error) return { ms, error: msg.error.message ?? "JSON-RPC error" };
      return { ms, result: msg.result };
    } catch (e) {
      const ms = performance.now() - started;
      if (e.name === "TimeoutError") return { ms, error: `no answer within ${TIMEOUT_MS / 1000} s` };
      return { ms, error: e.cause?.code ?? e.message };
    }
  }

  return {
    listTools: () => rpc("tools/list", {}),
    async callTool(name, args) {
      const r = await rpc("tools/call", { name, arguments: args });
      if (r.error || !r.result) return { ...r, text: undefined };
      const text = (r.result.content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
      return { ...r, text };
    },
  };
}

// Runs the eight promises against one engine. Each returns { id, kept, evidence }.
export async function runChecks(client, question) {
  const timings = [];
  const timed = async (label, pending) => {
    const r = await pending;
    timings.push({ label, ms: r.ms, error: r.error });
    return r;
  };
  const results = {};
  const set = (id, kept, evidence) => {
    results[id] = { id, kept: Boolean(kept), evidence };
  };

  // 1. offers: the engine lists find, inspect and open
  const tools = await timed("tools/list", client.listTools());
  const names = (tools.result?.tools ?? []).map((t) => t.name);
  const missing = ["find", "inspect", "open"].filter((n) => !names.includes(n));
  if (tools.error) set("offers", false, `tools/list failed: ${tools.error}`);
  else if (missing.length) set("offers", false, `missing ${missing.join(", ")}; lists ${names.join(", ") || "nothing"}`);
  else set("offers", true, `lists ${names.join(", ")}`);

  // The main question, used by several promises
  const first = await timed("find", client.callTool("find", { query: question }));
  const answer = first.text ?? "";
  const url = answer.match(URL_RE)?.[0];
  const date = answer.match(DATE_RE)?.[0];
  const lineId = answer.match(LINE_ID_RE)?.[1];
  const quote = answer.match(QUOTE_RE)?.[1];

  // 2. sourced: an answer from find carries a web address and a date
  if (first.error) set("sourced", false, `find failed: ${first.error}`);
  else if (!url || !date) set("sourced", false, `answer has ${url ? "a" : "no"} web address and ${date ? "a" : "no"} date`);
  else set("sourced", true, `${url} and ${date}`);

  // 3. small: an answer from find is at most 2,500 characters
  if (first.error) set("small", false, `find failed: ${first.error}`);
  else set("small", answer.length <= LIMIT_CHARS, `${answer.length} characters (limit ${LIMIT_CHARS.toLocaleString("en-US")})`);

  // 4. backed: the words find quotes come back when open is called for that line
  if (first.error) set("backed", false, `find failed: ${first.error}`);
  else if (!quote || !lineId || !url) set("backed", false, "answer has no quoted line, line id or web address to open");
  else {
    const opened = await timed("open", client.callTool("open", { url, slice_id: lineId }));
    if (opened.error) set("backed", false, `open failed: ${opened.error}`);
    else if (squash(opened.text ?? "").includes(squash(quote))) set("backed", true, `open(${lineId}) shows "${preview(quote, 80)}"`);
    else set("backed", false, `open(${lineId}) lacks "${preview(quote, 80)}"; it says: ${preview(opened.text ?? "", 160)}`);
  }

  // 5. honest: a question about a product that does not exist gets a plain "not found"
  const madeUp = `Zorblax Quantum 9000 ${Math.random().toString(36).slice(2, 7)}`;
  const missingAnswer = await timed("find (made-up product)", client.callTool("find", { query: `what is the default memory limit of ${madeUp}?` }));
  if (missingAnswer.error) set("honest", false, `find failed: ${missingAnswer.error}`);
  else {
    const t = missingAnswer.text;
    const saysNotFound = /not found/i.test(t);
    const gaveALine = LINE_ID_RE.test(t);
    if (saysNotFound && !gaveALine) set("honest", true, `"${preview(t, 70)}" for a made-up product`);
    else set("honest", false, `no plain "not found" for a made-up product; answer: ${preview(t, 160)}`);
  }

  // 6. outline: inspect lists the parts of a page and stays under 6,000 characters
  if (!url) set("outline", false, "no web address from find to inspect");
  else {
    const page = await timed("inspect", client.callTool("inspect", { url, query: question }));
    if (page.error) set("outline", false, `inspect failed: ${page.error}`);
    else {
      const text = page.text ?? "";
      const lines = text.split("\n").filter((l) => l.trim()).length;
      set(
        "outline",
        text.length < OUTLINE_CHARS && lines >= 3,
        `${text.length} characters, ${lines} lines (limit under ${OUTLINE_CHARS.toLocaleString("en-US")})`,
      );
    }
  }

  // 7. steady: the same question twice gives the same answer
  const again = await timed("find (repeat)", client.callTool("find", { query: question }));
  if (first.error || again.error) set("steady", false, `a call failed: ${first.error ?? again.error}`);
  else if (again.text === first.text) set("steady", true, "two identical answers");
  else set("steady", false, `second answer differs: "${preview(again.text, 100)}"`);

  // 8. quick: every call answers within 5 seconds
  const slowest = timings.reduce((a, b) => (b.ms > a.ms ? b : a));
  const failedCalls = timings.filter((t) => t.error);
  const quickOk = failedCalls.length === 0 && timings.every((t) => t.ms < LIMIT_MS);
  if (failedCalls.length) set("quick", false, `${failedCalls.length} call(s) failed, e.g. ${failedCalls[0].label}: ${failedCalls[0].error}`);
  else set("quick", quickOk, `${timings.length} calls, slowest ${slowest.label} ${Math.round(slowest.ms)} ms (limit 5,000 ms)`);

  return ["offers", "sourced", "small", "backed", "honest", "outline", "steady", "quick"].map((id) => results[id]);
}
