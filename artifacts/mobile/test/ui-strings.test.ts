import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CULTURES, LANGUAGES, SONG_DATABASE, getMomentsForEventType, type EventType } from "@/constants/data";
import { DICTIONARIES } from "@/constants/ui-strings";

// Every English text the app passes to tr() must be in every dictionary, with the same {placeholders}.
const ROOT = path.resolve(__dirname, "..");
const SOURCE_DIRS = ["app", "components", "context", "hooks", "lib", "constants"];
const LITERAL = /\b(?:tr|msg)\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/g;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "locales" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function parseLiteral(raw: string): string {
  if (raw.startsWith("'")) raw = `"${raw.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`;
  return JSON.parse(raw) as string;
}

const EVENT_TYPES: EventType[] = ["wedding", "birthday", "corporate", "party", "mehendi", "sangeet", "nikkah", "sweet16", "graduation"];

export function translatableKeys(): Map<string, string> {
  const keys = new Map<string, string>(); // key → where it was found
  for (const file of SOURCE_DIRS.flatMap((d) => sourceFiles(path.join(ROOT, d)))) {
    // Skip comment lines, which show tr() usage examples.
    const text = fs.readFileSync(file, "utf8").split("\n").filter((line) => !/^\s*(\/\/|\*)/.test(line)).join("\n");
    for (const match of text.matchAll(LITERAL)) {
      const key = parseLiteral(match[1]);
      if (!keys.has(key)) keys.set(key, path.relative(ROOT, file));
    }
  }
  // Data shown on screen through tr(moment.label) and friends.
  for (const type of EVENT_TYPES) {
    for (const m of getMomentsForEventType(type)) {
      for (const value of [m.label, m.subtitle, m.description, m.energyProfile]) if (value && !keys.has(value)) keys.set(value, "constants/data.ts");
    }
  }
  for (const item of [...CULTURES, ...LANGUAGES]) if (!keys.has(item.label)) keys.set(item.label, "constants/data.ts");
  // Song tags, shown through tagLabel(tr, tag) as e.g. "dhol drop".
  for (const song of SONG_DATABASE) {
    for (const tag of song.tags) {
      const key = tag.toLowerCase().replace(/[-_]/g, " ").trim();
      if (key && !keys.has(key)) keys.set(key, "constants/data.ts (song tag)");
    }
  }
  return keys;
}

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");

describe("UI string dictionaries", () => {
  const keys = translatableKeys();

  it("finds the translatable text", () => {
    expect(keys.size).toBeGreaterThan(150);
  });

  for (const [lang, dictionary] of Object.entries(DICTIONARIES)) {
    it(`${lang} has every key with the same placeholders`, () => {
      const missing = [...keys].filter(([key]) => !(key in dictionary)).map(([key, file]) => `${file}: ${key}`);
      const wrong = [...keys.keys()].filter((key) => key in dictionary && placeholders(key) !== placeholders(dictionary[key]));
      expect(missing, `missing in ${lang}`).toEqual([]);
      expect(wrong, `placeholder mismatch in ${lang}`).toEqual([]);
    });
  }
});

// `pnpm --filter @workspace/mobile exec vitest run test/ui-strings.test.ts` lists what is missing.
// To dump the missing keys as JSON: MISSING_KEYS_OUT=/path/file.json vitest run test/ui-strings.test.ts
if (process.env.MISSING_KEYS_OUT) {
  const keys = translatableKeys();
  const out: Record<string, string[]> = {};
  for (const [lang, dictionary] of Object.entries(DICTIONARIES)) out[lang] = [...keys.keys()].filter((k) => !(k in dictionary));
  fs.writeFileSync(process.env.MISSING_KEYS_OUT, JSON.stringify(out, null, 2));
}
