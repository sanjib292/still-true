// A minimal MCP over HTTP client. Reads plain JSON and event-stream replies.
const CALL_LIMIT_MS = 6_000; // a little over the 5 second promise, so slow calls can still be measured
const TOTAL_LIMIT_MS = 50_000; // keeps the whole command under 60 seconds

export class Engine {
  calls = []; // { name, ms, answered }
  #address;
  #session = null;
  #version = null;
  #nextId = 1;
  #deadline = Date.now() + TOTAL_LIMIT_MS;

  constructor(address) {
    this.#address = address;
  }

  async connect() {
    const hello = await this.#request("initialize", "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "engine-test", version: "1.0.0" },
    });
    this.#version = hello?.protocolVersion ?? null;
    await this.#post({ jsonrpc: "2.0", method: "notifications/initialized" }, AbortSignal.timeout(this.#timeLeft()))
      .then((response) => response.body?.cancel())
      .catch(() => {}); // some engines ignore or refuse this notice; the calls below tell the truth
  }

  async listTools() {
    const names = [];
    let cursor;
    do {
      const page = await this.#request("tools/list", "tools/list", cursor ? { cursor } : {});
      names.push(...(page?.tools ?? []).map((tool) => tool.name));
      cursor = page?.nextCursor;
    } while (cursor);
    return names;
  }

  callTool(name, args) {
    return this.#request(name, "tools/call", { name, arguments: args });
  }

  #timeLeft() {
    return Math.max(1, Math.min(CALL_LIMIT_MS, this.#deadline - Date.now()));
  }

  #post(message, signal) {
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    if (this.#session) headers["mcp-session-id"] = this.#session;
    if (this.#version) headers["mcp-protocol-version"] = this.#version;
    return fetch(this.#address, { method: "POST", headers, body: JSON.stringify(message), signal });
  }

  async #request(label, method, params) {
    const id = this.#nextId++;
    const started = performance.now();
    const record = { name: label, ms: 0, answered: false };
    this.calls.push(record);
    try {
      const response = await this.#post({ jsonrpc: "2.0", id, method, params }, AbortSignal.timeout(this.#timeLeft()));
      this.#session = response.headers.get("mcp-session-id") ?? this.#session;
      const reply = await readReply(response, id);
      record.answered = true;
      if (reply.error) throw new Error(`${label} was refused: ${reply.error.message}`);
      return reply.result;
    } catch (error) {
      if (error.name === "TimeoutError") throw new Error(`${label} gave no answer in time`);
      if (error.message === "fetch failed") throw new Error(`nothing answers at ${this.#address}`);
      throw error;
    } finally {
      record.ms = Math.round(performance.now() - started);
    }
  }
}

async function readReply(response, id) {
  if (!(response.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const body = await response.text();
    try {
      return JSON.parse(body);
    } catch {
      throw new Error(`the engine sent HTTP ${response.status} and no JSON`);
    }
  }
  // An event stream may stay open after the reply, so stop at the message with our id.
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of response.body) {
    buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, "\n");
    const events = buffer.split("\n\n");
    buffer = events.pop();
    for (const event of events) {
      const data = event.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      if (!data) continue;
      const message = JSON.parse(data);
      if (message.id === id) return message;
    }
  }
  throw new Error("the event stream ended without a reply");
}
