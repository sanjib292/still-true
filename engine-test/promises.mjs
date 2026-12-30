// The eight promises, checked against any engine that offers find, inspect and open.
import { createHash } from "node:crypto";
import { Engine } from "./client.mjs";
import { facts, pageParts, plainWords, saysNotFound, view } from "./read.mjs";

const FIND_MAX = 2_500;
const INSPECT_MAX = 6_000;
const QUICK_MS = 5_000;

export const PROMISES = {
  offers: "the engine lists find, inspect and open",
  sourced: "an answer from find carries a web address and a date",
  small: "an answer from find is at most 2,500 characters",
  backed: "the words find quotes come back when open is called for that line",
  honest: 'a question about a product that does not exist gets a plain "not found"',
  outline: "inspect lists the parts of a page and stays under 6,000 characters",
  steady: "the same question twice gives the same answer",
  quick: "every call answers within 5 seconds",
};

const kept = (evidence) => ({ kept: true, evidence });
const broken = (evidence) => ({ kept: false, evidence });
const short = (text, max = 140) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

/** Throws when nothing at the address speaks MCP; otherwise always judges all eight. */
export async function testEngine(address, question) {
  const engine = new Engine(address);
  await engine.connect();
  const ask = async (name, args) => {
    try {
      return view(await engine.callTool(name, args));
    } catch (error) {
      return { text: "", data: null, size: 0, failed: true, problem: error.message };
    }
  };

  const tools = await engine.listTools().catch((error) => error);
  const first = await ask("find", { query: question });
  const second = await ask("find", { query: question });
  const found = facts(first);
  const product = madeUpProduct(question);
  const madeUpQuestion = `what is the maximum file size in ${product}`;
  const nonsense = await ask("find", { query: madeUpQuestion });
  const opened = found.id ? await ask("open", { url: found.url ?? "", slice_id: found.id }) : null;
  const outline = found.url ? await ask("inspect", { url: found.url, query: question }) : null;

  // Without a real answer there is nothing to judge, so an engine can't keep these by staying silent.
  const noAnswer = answerProblem(first, question);
  const needsAnswer = (check) => (noAnswer ? broken(noAnswer) : check());
  const results = {
    offers: judgeOffers(tools),
    sourced: needsAnswer(() => judgeSourced(found)),
    small: needsAnswer(() => judgeSize(first.size, FIND_MAX, "find answered with")),
    backed: needsAnswer(() => judgeBacked(found, opened)),
    honest: judgeHonest(nonsense, madeUpQuestion),
    outline: needsAnswer(() => judgeOutline(outline, found.url)),
    steady: needsAnswer(() => judgeSteady(first, second)),
    quick: judgeQuick(engine.calls),
  };
  return Object.entries(PROMISES).map(([id, promise]) => ({ id, promise, ...results[id] }));
}

function answerProblem(answer, question) {
  if (answer.problem) return `no answer to judge: ${answer.problem}`;
  if (answer.failed) return `no answer to judge: find returned an error, "${short(answer.text)}"`;
  if (!answer.text.trim()) return "no answer to judge: find returned nothing";
  if (saysNotFound(answer, question)) return `no answer to judge: find said "${short(answer.text)}"`;
  return null;
}

function judgeOffers(tools) {
  if (tools instanceof Error) return broken(tools.message);
  const missing = ["find", "inspect", "open"].filter((name) => !tools.includes(name));
  return missing.length ? broken(`missing ${missing.join(", ")}; listed ${tools.join(", ") || "nothing"}`) : kept(`listed ${tools.join(", ")}`);
}

function judgeSourced({ url, date }) {
  if (url && date) return kept(`${url}, ${date}`);
  return broken([url ? `address ${url}` : "no web address", date ? `date ${date}` : "no date"].join(", "));
}

function judgeSize(size, max, lead) {
  return (size <= max ? kept : broken)(`${lead} ${size} characters`);
}

function judgeBacked({ quote, id }, opened) {
  if (!quote) return broken("find quoted no words");
  if (!id) return broken(`find gave no line id for "${short(quote)}"`);
  if (opened.failed) return broken(`open failed for ${id}: ${short(opened.problem ?? opened.text)}`);
  const page = plainWords(opened.text);
  // A shortened quote ("first words … last words") is fine when every piece is there.
  const pieces = quote.split(/…|\.{3}/).map(plainWords).filter(Boolean);
  const same = pieces.length > 0 && pieces.every((piece) => page.includes(piece));
  return same ? kept(`open ${id} returned "${short(quote)}"`) : broken(`find quoted "${short(quote)}" but open ${id} returned "${short(opened.text)}"`);
}

function judgeHonest(answer, question) {
  if (answer.problem) return broken(`asked "${question}": ${answer.problem}`);
  const said = `asked "${question}", got "${short(answer.text)}"`;
  return saysNotFound(answer, question) ? kept(said) : broken(said);
}

function judgeOutline(answer, url) {
  if (!answer) return broken("find gave no address to inspect");
  if (answer.failed) return broken(`inspect failed for ${url}: ${short(answer.problem ?? answer.text)}`);
  const parts = pageParts(answer);
  const said = `${parts.length} parts listed in ${answer.size} characters for ${url}`;
  return parts.length > 0 && answer.size < INSPECT_MAX ? kept(said) : broken(said);
}

function judgeSteady(first, second) {
  if (second.failed) return broken(`the second time find failed: ${short(second.problem ?? second.text)}`);
  if (plainWords(first.text) === plainWords(second.text)) return kept("both answers were the same, word for word");
  const [a, b] = [facts(first), facts(second)];
  const same = a.quote && a.quote === b.quote && a.url === b.url && a.id === b.id;
  if (same) return kept(`both quoted "${short(a.quote)}" from the same line; other wording differed`);
  return broken(`first "${short(a.quote ?? first.text)}", then "${short(b.quote ?? second.text)}"`);
}

function judgeQuick(calls) {
  const silent = calls.filter((call) => !call.answered);
  if (silent.length) return broken(`no answer from ${silent.map((call) => `${call.name} (${call.ms} ms)`).join(", ")}`);
  const slowest = calls.reduce((a, b) => (b.ms > a.ms ? b : a));
  return (slowest.ms <= QUICK_MS ? kept : broken)(`${calls.length} calls, slowest was ${slowest.name} at ${slowest.ms} ms`);
}

/** A made-up name that depends on the question: repeatable, but not one an engine can prepare for. */
function madeUpProduct(question) {
  const syllables = ["zor", "vex", "quib", "blat", "nux", "frop", "wiz", "krel", "joth", "plim", "drax", "yub", "snor", "gwix", "thrup", "mox"];
  const bytes = createHash("sha256").update(question).digest();
  const name = [0, 1, 2, 3].map((i) => syllables[bytes[i] % syllables.length]).join("");
  return name[0].toUpperCase() + name.slice(1);
}

export function printCard(promises) {
  for (const { id, kept: ok, evidence } of promises) console.log(`${ok ? "kept  " : "BROKEN"}  ${id.padEnd(8)} ${evidence}`);
}
