// zejif: month watch
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const VERSION = "0.3.6";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

export interface Result { status: "pass" | "note" | "repair"; note: string; fixed: string; hazard: boolean }

/** Add whole months to a calendar date two ways: clamped to month end, or rolled over into the next month. */
export function addMonths(y: number, m: number, d: number, n: number): { clamped: string; rolled: string } {
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return { clamped: day(Date.UTC(ny, nm - 1, Math.min(d, dim(ny, nm)))), rolled: day(Date.UTC(ny, nm - 1, d)) };
}

/** Turn calendar, ordinal and week dates and epoch numbers into [y, m, d] plus a flag for "was rewritten". */
export function toDate(s: string): { ymd: [number, number, number]; rewritten: boolean; zone?: string; leap?: boolean } | null {
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?\s*(Z|[+-]\d\d:?\d\d|[A-Za-z]{2,5})?$/.exec(s))) {
    const z = m[7] && !/^(Z|[+-])/i.test(m[7]) && !/^(UTC|GMT)$/i.test(m[7]) ? m[7] : undefined;
    return { ymd: [+m[1], +m[2], +m[3]], rewritten: false, zone: z, leap: m[6] === "60" };
  }
  let ms: number | null = null;
  if ((m = /^(\d{4})-(\d{3})$/.exec(s))) ms = Date.UTC(+m[1], 0, +m[2]);
  else if ((m = /^(\d{4})-?W(\d\d)(?:-?(\d))?$/.exec(s))) {
    const jan4 = new Date(Date.UTC(+m[1], 0, 4));
    ms = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 864e5 + ((+m[2] - 1) * 7 + (+(m[3] ?? 1) - 1)) * 864e5;
  } else if (/^\d{1,16}$/.test(s)) {
    const n = Number(s);
    ms = s.length <= 11 ? n * 1000 : s.length === 13 ? n : s.length === 16 ? Math.floor(n / 1000) : null;
  }
  if (ms === null) return null;
  const d = new Date(ms);
  return { ymd: [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()], rewritten: true };
}

export function check(raw: string): Result {
  const s = raw.trim();
  const mk = (status: Result["status"], note: string, fixed = s, hazard = false): Result => ({ status, note, fixed, hazard });
  const dur = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s);
  if (dur && s.length > 1 && !s.endsWith("T")) {
    if (dur[1] || dur[2]) return mk("note", `a month has no fixed length: ${dur[2] ? "P" + dur[2] + "M is" : "years and months are"} 28 to 31 days depending on the start date; PT...M means minutes`, s, true);
    return mk("pass", "duration has a fixed length");
  }
  const ex = /^(.+?)\s*\+\s*(\d+)\s*(?:months?|M)$/i.exec(s);
  const base = toDate(ex ? ex[1] : s);
  if (!base) return mk("note", "not a date, duration or `date + N months` expression");
  const [y, m, d] = base.ymd;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const n = ex ? Number(ex[2]) : 1;
  const r = addMonths(y, m, d, n);
  const what = base.rewritten ? ` (${s} is ${iso})` : "";
  const fixed = base.rewritten && !ex ? iso : s;
  const status: Result["status"] = base.rewritten ? "repair" : "pass";
  if (base.zone) return mk("note", `time zone abbreviations like ${base.zone} are ambiguous across regions; use an offset`, s);
  if (base.leap) return mk("note", "leap seconds exist in UTC but most systems ignore them", s);
  if (r.clamped !== r.rolled) return mk("note", `adding ${n} month${n === 1 ? "" : "s"} to ${iso} has no single right answer: ${r.clamped} if clamped, ${r.rolled} if rolled over${what}`, fixed, true);
  return mk(status, `${iso} + ${n} month${n === 1 ? "" : "s"} is ${r.clamped}${what}`, fixed);
}

export function run(argv: string[]): number {
  let silent = false, write = false, ndjson = false, stdin = false, file = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--silent") silent = true;
    else if (a === "--write") write = true;
    else if (a === "-") stdin = true;
    else if (a === "--format") {
      if (argv[++i] !== "ndjson") { console.error("zejif: --format only supports ndjson"); return 2; }
      ndjson = true;
    } else if (a.startsWith("--")) { console.error(`zejif: unknown option ${a}`); return 2; }
    else file = a;
  }
  if (!stdin && !file) { console.error("usage: zejif FILE"); return 2; }
  let text: string;
  try { text = readFileSync(stdin ? 0 : file, "utf8"); }
  catch { console.error(`zejif: cannot read ${stdin ? "stdin" : file}`); return 2; }
  const rows = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  let found = 0, hazards = 0;
  const fixed: string[] = [];
  rows.forEach((row, i) => {
    const r = check(row);
    fixed.push(r.fixed);
    if (r.status !== "pass") found++;
    if (r.hazard) hazards++;
    if (!silent) console.log(ndjson ? JSON.stringify({ timestamp: i + 1, status: r.status, note: r.note }) : `zejif [${r.status}] timestamp #${i + 1}: ${r.note}`);
  });
  if (rows.length && !silent && !ndjson) console.log(`zejif [pass] month watch: ${rows.length} line${rows.length === 1 ? "" : "s"}, ${hazards} month-end hazard${hazards === 1 ? "" : "s"}`);
  if (write) {
    const out = fixed.join("\n") + "\n";
    if (stdin) process.stdout.write(out);
    else writeFileSync(`${file}.fixed`, out);
  }
  return found ? 1 : 0;
}

export function selfTest(): void {
  const eq = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`${a} !== ${b}`); };
  eq(JSON.stringify(addMonths(2024, 1, 31, 1)), '{"clamped":"2024-02-29","rolled":"2024-03-02"}');
  eq(JSON.stringify(addMonths(2024, 11, 30, 2)), '{"clamped":"2025-01-30","rolled":"2025-01-30"}');
  eq(check("2024-03-15").status, "pass");
  eq(check("2024-01-31").hazard, true);
  eq(check("2024-W10-1").fixed, "2024-03-04");
  eq(check("2024-060").fixed, "2024-02-29");
  eq(check("1700000000").fixed, "2023-11-14");
  eq(check("P1M").hazard, true);
  eq(check("PT15M").status, "pass");
  eq(check("2024-01-30 + 1 month").hazard, true);
  eq(check("2024-01-02 10:00 CST").status, "note");
  eq(check("hello").status, "note");
  eq(run([]), 2);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) { selfTest(); console.log("self-test ok"); process.exit(0); }
  process.exitCode = run(args);
}
