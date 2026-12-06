type EnoValue =
  | { kind: "value"; value: string }
  | { kind: "list"; items: string[] }
  | { kind: "entries"; entries: Record<string, string> }
  | { kind: "block"; content: string }
  | { kind: "flag" };

export type EnoDocument = Map<string, EnoValue>;

const BLOCK_START = /^\s*(-{2,})\s*(\S.*?)\s*$/;
const FIELD = /^\s*([^:=\s][^:=]*?)\s*:\s*(.*?)\s*$/;
const ITEM = /^\s*-(?!-)\s*(.*?)\s*$/;
const ENTRY = /^\s*([^=]+?)\s*=\s*(.*?)\s*$/;

const isEmptyValue = (value: EnoValue) =>
  value.kind === "value" && value.value === "";

const isIgnored = (trimmed: string) =>
  trimmed === "" || trimmed.startsWith(">");

const blockEnd = (
  lines: string[],
  start: number,
  dashes: string,
  key: string
) => {
  const end = lines.findIndex((candidate, index) => {
    const match = index > start && candidate.match(BLOCK_START);
    return !!match && match[1] === dashes && match[2] === key;
  });
  return end === -1 ? lines.length : end;
};

const addItem = (current: EnoValue, text: string) => {
  if (isEmptyValue(current)) {
    Object.assign(current, { kind: "list", items: [] });
  }
  if (current.kind === "list" && text) {
    current.items.push(text);
  }
};

const addEntry = (current: EnoValue, key: string, text: string) => {
  if (isEmptyValue(current)) {
    Object.assign(current, { kind: "entries", entries: {} });
  }
  if (current.kind === "entries") {
    current.entries[key] = text;
  }
};

const readLine = (
  line: string,
  current: EnoValue | undefined,
  document: EnoDocument
): EnoValue | undefined => {
  const item = line.match(ITEM);
  if (item && current) {
    addItem(current, item[1]);
    return current;
  }

  const field = line.match(FIELD);
  if (field) {
    const value: EnoValue = { kind: "value", value: field[2] };
    document.set(field[1], value);
    return value;
  }

  const entry = line.match(ENTRY);
  if (entry && current) {
    addEntry(current, entry[1], entry[2]);
    return current;
  }

  document.set(line.trim(), { kind: "flag" });
  return undefined;
};

export const parseEno = (text: string): EnoDocument => {
  const document: EnoDocument = new Map();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let current: EnoValue | undefined;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (isIgnored(line.trim())) {
      continue;
    }

    const block = line.match(BLOCK_START);
    if (block) {
      const [, dashes, key] = block;
      const last = blockEnd(lines, index, dashes, key);
      document.set(key, {
        kind: "block",
        content: lines.slice(index + 1, last).join("\n"),
      });
      current = undefined;
      index = last;
      continue;
    }

    current = readLine(line, current, document);
  }

  for (const [key, value] of document) {
    if (isEmptyValue(value)) {
      document.delete(key);
    }
  }

  return document;
};

export const enoText = (document: EnoDocument, key: string) => {
  const value = document.get(key);
  if (value?.kind === "value") {
    return value.value;
  }
  if (value?.kind === "block") {
    return value.content.trim() || undefined;
  }
  return undefined;
};

export const enoList = (document: EnoDocument, key: string) => {
  const value = document.get(key);
  if (value?.kind === "list") {
    return value.items;
  }
  if (value?.kind === "value") {
    return [value.value];
  }
  return [];
};

export const enoEntries = (document: EnoDocument, key: string) => {
  const value = document.get(key);
  return value?.kind === "entries" ? value.entries : {};
};

export const enoFlag = (document: EnoDocument, key: string) =>
  document.get(key)?.kind === "flag";
