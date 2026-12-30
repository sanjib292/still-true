// Reads an engine's answer, whether it is plain text or JSON, without knowing whose engine it is.
const QUOTE_KEYS = ["quote", "quoted", "exact", "line", "text", "snippet", "excerpt", "passage", "answer", "content"];
const ID_KEYS = ["slice_id", "sliceId", "line_id", "lineId", "id"];
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE = new RegExp(
  `(?<!\\d)(?:19|20)\\d\\d[-/](?:0?[1-9]|1[0-2])[-/](?:3[01]|[12]\\d|0?[1-9])(?!\\d)` +
    `|\\b\\d{1,2} ${MONTH}\\.? \\d{4}\\b|\\b${MONTH}\\.? \\d{1,2},? \\d{4}\\b`,
  "i",
);
const URL_PATTERN = /https?:\/\/[^\s"'<>)\]}\\]+/g;
const NOT_FOUND =
  /not[ _]found|(?:could|can|did|do|does)(?: not|n[o']t|n’t) (?:find|have|cover|exist|know)|nothing (?:was )?found|found nothing|no (?:\w+ ){0,2}(?:results?|match(?:es)?|answers?|information|entry|entries|record)\b|not covered|unknown product/i;

const isObject = (value) => value !== null && typeof value === "object";
const firstString = (object, keys) => {
  const key = keys.find((name) => typeof object[name] === "string" && object[name].trim().length >= 3);
  return key ? object[key] : null;
};

/** The text an agent sees, its size, and the same answer as data when it is JSON. */
export function view(result) {
  const text = (result?.content ?? []).filter((part) => part.type === "text").map((part) => part.text).join("\n");
  const structured = isObject(result?.structuredContent) ? result.structuredContent : null;
  const data = structured ?? parseJson(text);
  const size = Math.max([...text].length, structured ? [...JSON.stringify(structured)].length : 0);
  return { text: data ? strings(data).join("\n") : text, data, size, failed: result?.isError === true };
}

function parseJson(text) {
  try {
    const value = JSON.parse(text);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

function strings(value) {
  if (isObject(value)) return Object.values(value).flatMap(strings);
  return typeof value === "string" || typeof value === "number" ? [String(value)] : [];
}

function objects(value) {
  if (!isObject(value)) return [];
  const inner = Object.values(value).flatMap(objects);
  return Array.isArray(value) ? inner : [value, ...inner];
}

/** The first quoted words, the id of that line, the first address and the first date. */
export function facts(answer) {
  const quoted = answer.data ? quoteInData(answer.data) : quoteInText(answer.text);
  const url = answer.text.match(URL_PATTERN)?.[0].replace(/[.,;:]+$/, "") ?? null;
  // Dates inside an address or inside the quoted words say nothing about the source.
  let rest = answer.text;
  if (quoted.quote) rest = rest.replace(quoted.quote, " ");
  const date = rest.replace(URL_PATTERN, " ").match(DATE)?.[0] ?? null;
  return { ...quoted, url, date };
}

function quoteInData(data) {
  const all = objects(data);
  const both = all.find((object) => firstString(object, QUOTE_KEYS) && firstString(object, ID_KEYS));
  if (both) return { quote: firstString(both, QUOTE_KEYS), id: firstString(both, ID_KEYS) };
  const pick = (keys) => all.map((object) => firstString(object, keys)).find(Boolean) ?? null;
  return { quote: pick(QUOTE_KEYS), id: pick(ID_KEYS) };
}

function quoteInText(text) {
  const match =
    text.match(/^\s*["“](.{3,})["”]\s*$/m) ??
    text.match(/“([^”]{3,})”/) ??
    text.match(/"([^"\n]{3,})"/) ??
    text.match(/^>\s*(.{3,})$/m);
  if (!match) return { quote: null, id: idInText(text) };
  const after = text.slice(match.index + match[0].length);
  return { quote: match[1].trim(), id: idInText(after) ?? idInText(text.slice(0, match.index)) };
}

function idInText(text) {
  const plain = text.replace(URL_PATTERN, " ");
  const labelled = plain.match(/\b(?:(?:slice|line|section|chunk|passage)[ _-]?)?id\b["'`]?\s*[:=]\s*["'`]?([^\s"'`,)\]}]+)/i);
  const bare = plain.match(/(?<![\w])([\w.-]+[:#][0-9a-z]{4,})(?![\w])/i);
  return (labelled ?? bare)?.[1].replace(/[.;]+$/, "") ?? null;
}

/** True when the answer opens by saying it has nothing, before it quotes any words. */
export function saysNotFound(answer, query) {
  if (answer.data) {
    const empty = objects(answer.data).some(
      (object) => object.found === false || ["results", "matches", "answers"].some((key) => Array.isArray(object[key]) && object[key].length === 0),
    );
    if (empty) return true;
  }
  const asked = plainWords(query);
  // An engine may repeat the question in quotes ("X" not found); that is not a quoted answer.
  const text = answer.text.replace(/["“]([^"”\n]+)["”]/g, (whole, words) => (asked.includes(plainWords(words)) ? "" : whole));
  return NOT_FOUND.test(text.split(/["“]/)[0].slice(0, 300));
}

/** Lower case, one space between words, no quote marks or markdown marks. */
export function plainWords(text) {
  return text.normalize("NFKC").toLowerCase().replace(/["'`“”‘’*_]/g, "").replace(/\s+/g, " ").trim();
}

/** The names of the page parts an inspect answer lists. */
export function pageParts(answer) {
  if (answer.data) {
    const lists = objects(answer.data).flatMap((object) => Object.entries(object)).filter(([, value]) => Array.isArray(value) && value.length > 0);
    const named = lists.find(([key]) => /section|part|outline|heading|toc|slice/i.test(key)) ?? lists.find(([, value]) => value.length > 1);
    return named ? distinct(named[1].map((item) => strings(item).join(" "))) : [];
  }
  const lines = answer.text.split("\n").map((line) => line.trim()).filter((line) => line && line.length <= 200);
  const label = lines.findIndex((line) => /^#*\s*(?:sections|parts|outline|headings|(?:table of )?contents)\b[^:]{0,40}:?$/i.test(line));
  if (label >= 0 && label < lines.length - 1) return distinct(lines.slice(label + 1));
  const items = distinct(lines.filter((line) => /^(?:[-*•]|#{1,6}|\d+[.)]|[\w.-]+[:#]\w{4,})\s+\S/.test(line)));
  return items.length > 1 ? items : [];
}

const distinct = (names) => [...new Set(names.map((name) => name.trim()).filter(Boolean))];
