// Pretend engines about a kettle manual. One keeps every promise; each flaw breaks exactly one.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PAGE = "https://kettle.example/manual";
const LINES = {
  "manual:a1b2c3": "The kettle holds 1.5 litres of water.",
  "manual:d4e5f6": "Fill the kettle no higher than the 1.5 litre mark.",
};
const [MAIN, OTHER] = Object.keys(LINES);
const PARTS = ["Getting started", "Filling the kettle", "Cleaning", "Safety"];
export const QUESTION = "how much water does the kettle hold";
export const FLAWS = {
  offers: "leaves open off its list",
  sourced: "gives no date",
  small: "pads its answer past 2,500 characters",
  backed: "quotes 1.5 litres, but the line says 1.7",
  honest: "answers a question about a product that does not exist",
  outline: "describes the page without listing its parts",
  steady: "quotes another line the second time",
  quick: "takes over 5 seconds to inspect",
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** `style` is "text" (plain text, JSON replies) or "data" (JSON answers over an event stream, with a session). */
export async function startPretend({ flaw = null, style = "text" } = {}) {
  let asked = 0;
  const session = randomUUID();

  const tools = {
    find({ query }) {
      if (!/kettle/i.test(query) && flaw !== "honest") {
        return style === "data" ? { found: false, message: "No match." } : `NOT FOUND. Nothing here covers "${query}".`;
      }
      asked += 1;
      const id = flaw === "steady" && asked % 2 === 0 ? OTHER : MAIN;
      if (style === "data") return { results: [{ quote: LINES[id], slice_id: id, url: PAGE, updated: "2026-11-02T09:00:00Z" }] };
      const date = flaw === "sourced" ? "" : " (updated 2 November 2026)";
      const padding = flaw === "small" ? `\n${"More about kettles. ".repeat(150)}` : "";
      return `"${LINES[id]}"\nSource: ${PAGE}${date}\nLine id: ${id}${padding}`;
    },
    async inspect() {
      if (flaw === "quick") await wait(5_300);
      if (style === "data") return { url: PAGE, sections: PARTS.map((title) => ({ title })) };
      if (flaw === "outline") return "This page is a manual. It tells you how to use a kettle and look after it.";
      return `${PAGE}\nParts:\n${PARTS.map((title) => `- ${title}`).join("\n")}`;
    },
    open({ slice_id }) {
      const line = LINES[slice_id] ?? "No such line.";
      const shown = flaw === "backed" ? line.replace("1.5", "1.7") : line;
      return style === "data" ? { url: PAGE, lines: [shown] } : `${PAGE}\n> ${shown}`;
    },
  };

  const answer = async ({ method, params }) => {
    if (method === "initialize") return { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "pretend", version: "1" } };
    if (method === "tools/list") {
      const names = Object.keys(tools).filter((name) => !(flaw === "offers" && name === "open"));
      return { tools: names.map((name) => ({ name, inputSchema: { type: "object" } })) };
    }
    const said = await tools[params.name](params.arguments);
    return { content: [{ type: "text", text: typeof said === "string" ? said : JSON.stringify(said) }] };
  };

  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const message = JSON.parse(body);
    if (style === "data" && message.method !== "initialize" && request.headers["mcp-session-id"] !== session) {
      return response.writeHead(400).end("missing session");
    }
    if (message.id === undefined) return response.writeHead(202).end();
    const reply = JSON.stringify({ jsonrpc: "2.0", id: message.id, result: await answer(message) });
    if (style === "data") {
      response.writeHead(200, { "content-type": "text/event-stream", "mcp-session-id": session });
      return response.end(`event: message\ndata: ${reply}\n\n`);
    }
    response.writeHead(200, { "content-type": "application/json" }).end(reply);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address: `http://127.0.0.1:${server.address().port}/mcp`,
    stop: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
