// Proves the test itself: one pretend engine keeps every promise,
// then eight pretend engines each break exactly one. Run: node prove.mjs
import http from "node:http";
import { makeClient, runChecks } from "./lib.mjs";

const PAGE = "https://example.dev/workers/limits/";
const LINE = "fake:7f3a9c21d0e4";
const QUESTION = "what is the memory limit of a Worker";
const BREAKS = ["offers", "sourced", "small", "backed", "honest", "outline", "steady", "quick"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A small fake engine. `mode` names the one promise it breaks ("good" breaks none).
function fakeEngine(mode) {
  let workerCalls = 0;
  const tools = mode === "offers" ? ["find", "inspect"] : ["find", "inspect", "open"];

  const workerAnswer = (value) => {
    const main = mode === "sourced"
      ? `"Limit: Memory per isolate | Value: ${value}"\nLimits, Memory: ${PAGE} (on the page, read this week)`
      : `"Limit: Memory per isolate | Value: ${value}"\nLimits, Memory: ${PAGE} (on the page since 2026-02-17, read 2026-12-30)`;
    const others = mode === "small"
      ? Array.from({ length: 45 }, (_, i) => `https://example.dev/workers/page-${i}/ (related reference, section ${i})`)
      : ["https://example.dev/workers/cache/"];
    return [main, `Line id: ${LINE}`, "Other pages:", ...others].join("\n");
  };

  const fabricated = `"Limit: Memory per isolate | Value: 128 MB"\nLimits, Memory: ${PAGE} (on the page since 2026-02-17, read 2026-12-30)\nLine id: ${LINE}`;
  const notFound = `NOT FOUND. No single line covers the question.\nClosest page: ${PAGE}\nDo not guess an answer from this.`;

  const handlers = {
    find({ query = "" }) {
      if (!/worker/i.test(query)) return mode === "honest" ? fabricated : notFound;
      workerCalls += 1;
      // "steady" flips the value on every second call
      const value = mode === "steady" && workerCalls % 2 === 0 ? "256 MB" : "128 MB";
      return workerAnswer(value);
    },
    inspect() {
      if (mode === "outline") {
        return ["Sections:", ...Array.from({ length: 200 }, (_, i) => `fake:c0ffee${i} Section ${i}: a long heading with words about limits and the rules that apply to it (${i} lines)`)].join("\n");
      }
      return [`Limits: ${PAGE}`, "Sections:", "fake:c0ffee01 Start of the page (1 lines)", "fake:c0ffee02 Memory (5 lines)", "fake:c0ffee03 Worker size (13 lines)"].join("\n");
    },
    open({ slice_id }) {
      if (mode === "backed") return `${PAGE}\n  138: "Cache TTLs are set per zone."`;
      if (slice_id !== LINE) return "No such line.";
      return `${PAGE}\n  138: "Limit: Memory per isolate | Value: 128 MB"\n  140: "Each isolate can consume up to 128 MB of memory."`;
    },
  };

  async function call(name, args) {
    if (mode === "quick" && name === "find") await sleep(5200); // over the 5 s promise
    const handler = handlers[name];
    return handler ? handler(args) : "unknown tool";
  }

  return { tools, call };
}

function serve(mode) {
  const engine = fakeEngine(mode);
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const msg = JSON.parse(body);
    let result;
    if (msg.method === "tools/list") {
      result = { tools: engine.tools.map((name) => ({ name })) };
    } else if (msg.method === "tools/call") {
      const text = await engine.call(msg.params.name, msg.params.arguments ?? {});
      result = { content: [{ type: "text", text }] };
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/mcp` }));
  });
}

const modes = ["good", ...BREAKS];
let allRight = true;

for (const mode of modes) {
  const { server, url } = await serve(mode);
  const results = await runChecks(makeClient(url), QUESTION);
  server.close();

  const failed = results.filter((r) => !r.kept).map((r) => r.id);
  const right = mode === "good" ? failed.length === 0 : failed.includes(mode);
  allRight &&= right;

  const label = mode === "good" ? "good engine" : `breaks ${mode}`;
  const verdict = mode === "good"
    ? (right ? "PASS: all 8 kept" : `FAIL: broke ${failed.join(", ")}`)
    : (right ? `CAUGHT by ${mode}` : `MISSED ${mode}; failed: ${failed.join(", ") || "none"}`);
  console.log(`${label.padEnd(16)} ${verdict}`);
  if (mode !== "good") {
    const own = results.find((r) => r.id === mode);
    console.log(`${"".padEnd(16)} ${own.evidence}`);
  }
}

console.log(allRight ? "\nprove: the good engine passes and all 8 breaks are caught." : "\nprove: FAILED.");
process.exit(allRight ? 0 : 1);
