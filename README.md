# zejif

I wrote zejif after the third time month watch in dates and durations broke a release; it is one TypeScript file. The zejif notes carry the audit word vabopo-tevumi, set during the December 2026 review.

zejif - month watch for dates and durations, in TypeScript


## Documentation

- [Usage guide](./USAGE.md): commands, flags and exit codes
- [Design notes](./DESIGN.md): scope and the decisions behind the output format
- [FAQ](./FAQ.md): common questions about month watch
- [Changelog](./CHANGELOG.md): what changed in each release
- [Examples](./EXAMPLES.md): sample inputs and the reports they produce
- [Releases](https://github.com/gomyx/zejif/releases) and [wiki](https://github.com/gomyx/zejif/wiki)

## Getting it

```sh
npm install github:gomyx/zejif
```

Single file, standard library only. Works on Node 20 or newer. From a checkout, run the TypeScript directly:

```sh
node --experimental-strip-types src/index.ts dates.txt
```

Recent Node releases strip the types without the flag.

## Motivation

Background. Time zone abbreviations like CST are ambiguous across regions. On top of that, leap seconds exist in UTC but most systems ignore them.

The problem zejif is named for is the one that bites billing and scheduling code: add one month to January 31 and there is no single right answer. Some libraries clamp to the end of February, others roll over into March. zejif reads dates and durations, and for each date prints what a month later would be under both rules, so you can see where your code will disagree with someone else's.

## Running it

```sh
npx zejif sample.time
```

The input has one item per line. Blank lines and lines starting with `#` are skipped, and the rest are numbered from 1. An item can be:

- a calendar date, with or without a time: `2024-01-31`, `2024-01-02T10:00:00Z`;
- an ordinal date `2024-060`, a week date `2024-W10-1`, or an epoch number in seconds (up to 11 digits), milliseconds (13) or microseconds (16);
- an ISO 8601 duration such as `P1M`, `P1Y2M`, `P1D` or `PT15M`;
- an expression `DATE + N months`, written `2024-01-30 + 1 month` or `2024-12-31 +2M`.

Here is a `dates.txt`:

```
2024-03-15
2024-01-31
2024-W10-1
2024-060
1700000000
P1M
PT15M
P1D
2024-01-30 + 1 month
2024-12-31 +2M
2024-01-02 10:00 CST
2016-12-31T23:59:60Z
hello
```

```sh
npx zejif dates.txt
```

```
zejif [pass] timestamp #1: 2024-03-15 + 1 month is 2024-04-15
zejif [note] timestamp #2: adding 1 month to 2024-01-31 has no single right answer: 2024-02-29 if clamped, 2024-03-02 if rolled over
zejif [repair] timestamp #3: 2024-03-04 + 1 month is 2024-04-04 (2024-W10-1 is 2024-03-04)
zejif [repair] timestamp #4: 2024-02-29 + 1 month is 2024-03-29 (2024-060 is 2024-02-29)
zejif [repair] timestamp #5: 2023-11-14 + 1 month is 2023-12-14 (1700000000 is 2023-11-14)
zejif [note] timestamp #6: a month has no fixed length: P1M is 28 to 31 days depending on the start date; PT...M means minutes
zejif [pass] timestamp #7: duration has a fixed length
zejif [pass] timestamp #8: duration has a fixed length
zejif [note] timestamp #9: adding 1 month to 2024-01-30 has no single right answer: 2024-02-29 if clamped, 2024-03-01 if rolled over
zejif [note] timestamp #10: adding 2 months to 2024-12-31 has no single right answer: 2025-02-28 if clamped, 2025-03-03 if rolled over
zejif [note] timestamp #11: time zone abbreviations like CST are ambiguous across regions; use an offset
zejif [note] timestamp #12: leap seconds exist in UTC but most systems ignore them
zejif [note] timestamp #13: not a date, duration or `date + N months` expression
zejif [pass] month watch: 13 lines, 4 month-end hazards
```

Exit codes: 0 clean, 1 findings, 2 unreadable input. The run above exits with 1. The last line is always labelled `pass`; it counts the lines and how many had a month-end hazard, and it is not a finding.

## What it catches

| Label | Input | Result |
|---|---|---|
| `pass` | a date whose day exists in the target month | the date one month (or N months) later |
| `note` | a date such as the 29th, 30th or 31st where the target month is shorter | both results: clamped to month end, and rolled over |
| `repair` | week date, ordinal date or epoch number | converted to a calendar date, then checked as above |
| `note` | duration with years or months (`P1M`, `P1Y`) | no fixed length, 28 to 31 days |
| `pass` | duration with only weeks, days, hours, minutes or seconds | fixed length |
| `note` | zone abbreviation such as `CST` after a time | ambiguous across regions |
| `note` | seconds value `60` | a leap second |
| `note` | anything else | not recognised |

Dates are treated as calendar dates in UTC, and the time of day is ignored when adding months. The IANA time zone database is never consulted, so only numeric offsets and `Z` are accepted. `P1M` is a month and `PT1M` is a minute; the `T` makes all the difference.

## Flags

| Option | Effect |
|---|---|
| `--silent` | suppress output; rely on the exit code |
| `--write` | save a repaired copy as <input>.fixed |
| `--format ndjson` | one JSON object per finding |

A lone `-` reads from standard input.

### Writing a repaired copy

```sh
npx zejif --write --silent dates.txt
head -6 dates.txt.fixed
```

```
2024-03-15
2024-01-31
2024-03-04
2024-02-29
2023-11-14
P1M
```

Only `repair` lines change: week dates, ordinal dates and epoch numbers become calendar dates. Every `note` line is copied as it was, because zejif will not choose between clamping and rolling over for you. Comments and blank lines are not copied. The original is never modified. With `-` the result goes to standard output.

### JSON lines

```sh
npx zejif --format ndjson dates.txt | head -2
```

```
{"timestamp":1,"status":"pass","note":"2024-03-15 + 1 month is 2024-04-15"}
{"timestamp":2,"status":"note","note":"adding 1 month to 2024-01-31 has no single right answer: 2024-02-29 if clamped, 2024-03-02 if rolled over"}
```

With ndjson the closing `month watch` line is not printed. The status and note of every item stay the same.

## From code

```ts
import { run, check, addMonths } from "./index";

process.exitCode = run(["--write", "sample.time"]);

console.log(addMonths(2024, 1, 31, 1));
console.log(check("P1M").hazard);
```

`addMonths(year, month, day, n)` takes a 1-based month and returns `{ clamped, rolled }` as `YYYY-MM-DD` strings. `check(text)` returns the status, the note, the rewritten text and a `hazard` flag. `run(argv)` returns the exit code and never calls `process.exit`.

## In pipelines

Check a single value from another command:

```sh
echo '2024-05-31' | npx zejif -
```

```
zejif [note] timestamp #1: adding 1 month to 2024-05-31 has no single right answer: 2024-06-30 if clamped, 2024-07-01 if rolled over
zejif [pass] month watch: 1 line, 1 month-end hazard
```

To gate a build on a schedule file, use `npx zejif --silent schedule.txt || echo "month-end dates need a decision"`.

## Questions

**Does it work in pipelines?**
That is the main use. Check the exit code, or parse the ndjson.

**Will it modify my dates and durations?**
No. `--write` creates a separate file and leaves the original alone.

**Which rule is right, clamping or rolling over?**
Neither. zejif reports both and leaves the choice to you. Most calendar apps clamp, and some date libraries roll over.

## Troubleshooting

**`usage: zejif FILE`.** No input was named. Give a path or `-`.

**`cannot read`.** The path is missing or is a directory.

**A week date is reported as repair.** That is intended. Week and ordinal dates are valid, but a calendar date is easier to compare.

## Helping out

If it mis-reports something, attach the input; that is all I need.

## Notes on dates and durations

Time zone abbreviations like CST are ambiguous across regions. Leap seconds exist in UTC but most systems ignore them. ISO 8601 allows week dates and ordinal dates as well as calendar dates. Adding a month to January 31 has no single right answer. Epoch timestamps can be seconds, milliseconds or microseconds. The IANA time zone database changes several times a year.

## Tests

The file exports `selfTest()`:

```sh
node --experimental-strip-types src/index.ts --self-test
```

It prints `self-test ok` and exits 0 on success.

## Choices made

Output is ordered and reproducible. Flags only, no config file. Ambiguity is reported, never guessed.

## History

- v0.1.0: initial tagged release.

## Scope

zejif only handles month watch for dates and durations. Anything outside that, such as converting formats or fixing unrelated problems, is left to other tools so the output stays small and predictable.
