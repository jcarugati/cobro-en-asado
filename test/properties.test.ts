import * as fc from "fast-check";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { describe, expect, it } from "vitest";
import { groupDigits } from "../src/domain/format.ts";
import { decodeGameSegments, GAME_ROUNDS, gameCardPath, MAX_SEED } from "../src/domain/game.ts";
import { groupWhileTyping, parsePay, withDots } from "../src/domain/pay.ts";
import { decodePlanSegments, MAX_PEOPLE, MIN_PEOPLE, planCardPath } from "../src/domain/planner.ts";
import { decodeShareSegments, encodeSharePath, type ShareResult } from "../src/domain/share.ts";
import { UNITS } from "../src/domain/units.ts";

// A fixed seed keeps CI deterministic; a failure prints its counterexample and replays with the same seed.
const runs = { seed: 20261208, numRuns: 1000 };

const FIRST_MONTH = 2016 * 12 + 11;
const LAST_MONTH = 2099 * 12 + 11;
const monthOf = (index: number) => `${Math.floor(index / 12)}${String(index % 12 + 1).padStart(2, "0")}`;
const inMonths = (value: string) => /^\d{4}(0[1-9]|1[0-2])$/.test(value) && value >= monthOf(FIRST_MONTH) && value <= monthOf(LAST_MONTH);
const month = fc.integer({ min: FIRST_MONTH, max: LAST_MONTH }).map((index) => monthOf(index));
const monthPair = fc.uniqueArray(fc.integer({ min: FIRST_MONTH, max: LAST_MONTH }), { minLength: 2, maxLength: 2 })
  .map(([a, b]) => ({ thenMonth: monthOf(Math.min(a!, b!)), month: monthOf(Math.max(a!, b!)) }));
const unit = fc.constantFrom(...UNITS.map((item) => item.slug));
const count = fc.integer({ min: 0, max: 1_000_000 });

const shareResult: fc.Arbitrary<ShareResult> = fc.oneof(
  fc.record({ kind: fc.constantFrom("p" as const, "o" as const), unit, count, altCount: count, month }),
  fc.record({ kind: fc.constant("t" as const), unit, thenCount: count, nowCount: count }).chain((result) => monthPair.map((months) => ({ ...result, ...months }))),
);

// Just past each limit, and other spellings of a small number.
const nearToken = fc.constantFrom(
  String(MIN_PEOPLE - 1), String(MAX_PEOPLE + 1), String(GAME_ROUNDS + 1), String(MAX_SEED + 1), "1000001",
  monthOf(FIRST_MONTH - 1), monthOf(LAST_MONTH + 1), "202000", "202013",
  "-1", "1.5", "1.0", "+1", "01", "1e3", " 1", "",
);
// Mostly near-valid tokens, so accepted paths are common and non-canonical spellings of them get tried.
const segment = fc.oneof(
  fc.constantFrom("p", "o", "t", "a", "j", ...UNITS.map((item) => item.slug)),
  nearToken,
  // Months just before, within and just after the range.
  fc.integer({ min: FIRST_MONTH - 24, max: FIRST_MONTH - 1 }).map(monthOf),
  fc.integer({ min: LAST_MONTH + 1, max: LAST_MONTH + 24 }).map(monthOf),
  fc.integer({ min: -2, max: 1_000_002 }).map(String),
  fc.integer({ min: 999_999, max: 9_999_999 }).map(String),
  fc.tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 1000 })).map(([zeros, n]) => "0".repeat(zeros) + n),
  month,
  fc.integer({ min: 0, max: 999_999 }).map((n) => String(n).padStart(6, "0")),
  fc.string({ unit: fc.constantFrom(..."0123456789+-.e x\n"), maxLength: 8 }),
  fc.string({ maxLength: 4 }),
);
const segments = fc.array(segment, { maxLength: 7 });
// A valid link with one segment swapped for, or joined by, a near-miss token or any of the above, or with one dropped: near misses, and other valid spellings.
const nearMiss = (valid: fc.Arbitrary<string[]>) => fc.tuple(valid, fc.nat(), fc.oneof({ weight: 3, arbitrary: nearToken }, { weight: 1, arbitrary: segment }), fc.constantFrom("swap", "swap", "add", "drop"))
  .map(([parts, index, other, edit]) => edit === "swap" ? parts.with(index % parts.length, other)
    : edit === "add" ? parts.toSpliced(index % (parts.length + 1), 0, other) : parts.toSpliced(index % parts.length, 1));
const plan = fc.record({ people: fc.integer({ min: MIN_PEOPLE, max: MAX_PEOPLE }) }).chain((input) => monthPair.map((months) => ({ ...input, ...months })));
const game = fc.record({ score: fc.integer({ min: 0, max: GAME_ROUNDS }), total: fc.constant(GAME_ROUNDS), seed: fc.integer({ min: 0, max: MAX_SEED }), month });

describe("share link parsers", () => {
  it("decode what the pay-result encoder builds", () => {
    fc.assert(fc.property(shareResult, (result) => {
      const path = Option.getOrThrow(encodeSharePath(result));
      expect(decodeShareSegments(path.split("/").slice(2))).toEqual(Option.some(result));
    }), runs);
  });
  it("accept a pay-result path only in the one spelling the encoder builds, with counts and months in range", () => {
    const valid = shareResult.map((result) => Option.getOrThrow(encodeSharePath(result)).split("/").slice(2));
    fc.assert(fc.property(fc.oneof(segments, nearMiss(valid)), (parts) => {
      const decoded = decodeShareSegments(parts);
      if (Option.isNone(decoded)) return;
      const result = decoded.value;
      expect(encodeSharePath(result)).toEqual(Option.some(`/c/${parts.join("/")}`));
      expect(["p", "o", "t"]).toContain(result.kind);
      expect(UNITS.map((item) => item.slug)).toContain(result.unit);
      const counts = result.kind === "t" ? [result.thenCount, result.nowCount] : [result.count, result.altCount];
      expect(counts.every((n) => Number.isInteger(n) && n >= 0 && n <= 1_000_000)).toBe(true);
      expect((result.kind === "t" ? [result.thenMonth, result.month] : [result.month]).every(inMonths)).toBe(true);
    }), runs);
  });
  it("decode what the planner and game links build, and nothing else or out of range", () => {
    fc.assert(fc.property(plan, (input) => {
      expect(decodePlanSegments(planCardPath(input).split("/").slice(3))).toEqual(Option.some(input));
    }), runs);
    fc.assert(fc.property(game, (result) => {
      expect(decodeGameSegments(gameCardPath(result).split("/").slice(3))).toEqual(Option.some(result));
    }), runs);
    const near = fc.oneof(segments, nearMiss(plan.map((input) => planCardPath(input).split("/").slice(3))), nearMiss(game.map((result) => gameCardPath(result).split("/").slice(3))));
    fc.assert(fc.property(near, (parts) => {
      const planned = decodePlanSegments(parts);
      if (Option.isSome(planned)) {
        const { people, thenMonth, month } = planned.value;
        expect(planCardPath(planned.value)).toBe(`/card/a/${parts.join("/")}`);
        expect(Number.isInteger(people) && people >= MIN_PEOPLE && people <= MAX_PEOPLE && inMonths(thenMonth) && inMonths(month)).toBe(true);
      }
      const played = decodeGameSegments(parts);
      if (Option.isSome(played)) {
        const { score, total, seed, month } = played.value;
        expect(gameCardPath(played.value)).toBe(`/card/j/${parts.join("/")}`);
        expect(total === GAME_ROUNDS && [score, seed].every((n) => Number.isInteger(n) && n >= 0) && score <= total && seed <= MAX_SEED && inMonths(month)).toBe(true);
      }
    }), runs);
  });
  it("accept a then-and-now or planner link only when its first month is the earlier one", () => {
    const close = fc.tuple(fc.integer({ min: FIRST_MONTH, max: LAST_MONTH }), fc.integer({ min: -2, max: 2 }))
      .map(([index, step]) => [monthOf(index), monthOf(Math.min(LAST_MONTH, Math.max(FIRST_MONTH, index + step)))] as const);
    fc.assert(fc.property(unit, count, count, fc.integer({ min: MIN_PEOPLE, max: MAX_PEOPLE }), close, (slug, then, now, people, [first, second]) => {
      expect(Option.isSome(decodeShareSegments(["t", slug, String(then), String(now), first, second]))).toBe(first < second);
      expect(Option.isSome(decodePlanSegments([String(people), first, second]))).toBe(first < second);
    }), runs);
  });
});

describe("pay input parsers", () => {
  const space = fc.constantFrom("", " ", "\u00a0", "\t", "\n", "  ");
  // Whole pesos, mostly within the 10^12 cap and some at zero, around the cap and past it, with or without thousands dots, with optional cents after a comma.
  const written = fc.record({
    pesos: fc.oneof(fc.integer({ min: 0, max: 1e12 }), fc.constantFrom(0, 1, 1e12), fc.integer({ min: 1e12 - 100, max: 1e12 + 100 }), fc.integer({ min: 0, max: 1e15 })),
    cents: fc.option(fc.oneof(fc.constantFrom("0", "00", "01"), fc.stringMatching(/^\d{1,2}$/))),
    dots: fc.boolean(),
    sign: fc.constantFrom("", "$", "$ ", "$\u00a0"),
    before: space,
    after: space,
  }).map(({ pesos, cents, dots, sign, before, after }) => ({
    text: `${before}${sign}${dots ? groupDigits(String(pesos)) : String(pesos)}${cents === null ? "" : `,${cents}`}${after}`,
    value: Number(cents === null ? pesos : `${pesos}.${cents}`),
  }));
  // Dots at random places in a whole amount, mostly not where thousands go.
  const dotted = fc.tuple(fc.integer({ min: 1, max: 1e12 }), fc.uniqueArray(fc.nat(), { minLength: 1, maxLength: 4 }))
    .map(([pesos, cuts]) => {
      const digits = String(pesos);
      const at = new Set(cuts.map((cut) => 1 + cut % Math.max(1, digits.length - 1)));
      return { pesos, text: [...digits].map((digit, index) => (at.has(index) ? "." : "") + digit).join("") };
    });
  // Amounts with one slip: a leading zero, or a third cent digit.
  const slipped = fc.tuple(fc.integer({ min: 1, max: 1e9 }), fc.boolean(), fc.boolean()).map(([pesos, dots, cents]) => {
    const whole = dots ? groupDigits(String(pesos)) : String(pesos);
    return cents ? `${whole},${String(pesos % 1000).padStart(3, "0")}` : `0${whole}`;
  });
  // Keystroke soup, plus well-written, misdotted, slipped and blank amounts, so near misses of every rule are common.
  const typed = fc.oneof(
    fc.string({ unit: fc.constantFrom(..."0123456789..,,$ -+e a"), maxLength: 18 }),
    written.map(({ text }) => text),
    dotted.map(({ text }) => text),
    slipped,
    fc.tuple(space, fc.constantFrom("", "$", "$ "), space).map((parts) => parts.join("")),
  );

  it("read back any amount the way it is written, and refuse zero and anything past the cap", () => {
    fc.assert(fc.property(written, ({ text, value }) => {
      expect(parsePay(text)).toEqual(value > 0 && value <= 1e12 ? Result.succeed(value) : Result.fail("invalid"));
    }), runs);
  });
  it("accept thousands dots only every three digits from the right", () => {
    fc.assert(fc.property(dotted, ({ pesos, text }) => {
      expect(parsePay(text)).toEqual(text === groupDigits(String(pesos)) ? Result.succeed(pesos) : Result.fail("invalid"));
    }), runs);
  });
  it("accept only a positive amount up to 10^12, in one of the two spellings the page writes, and call only a blank field empty", () => {
    fc.assert(fc.property(typed, (text) => {
      const parsed = parsePay(text);
      // A blank field, or just the sign, is empty, so the page shows no error hint.
      if (Result.isFailure(parsed)) {
        expect(parsed.failure).toBe(text.trim().replace(/^\$\s*/, "") === "" ? "empty" : "invalid");
        return;
      }
      expect(parsed.success).toBeGreaterThan(0);
      expect(parsed.success).toBeLessThanOrEqual(1e12);
      // Whole pesos plain or grouped, never with leading zeros or stray dots, then at most one comma and two cents.
      const [whole, cents, ...rest] = text.trim().replace(/^\$\s*/, "").split(",");
      const pesos = String(Math.trunc(parsed.success));
      expect([pesos, groupDigits(pesos)]).toContain(whole);
      expect(rest).toEqual([]);
      if (cents !== undefined) expect(cents).toMatch(/^\d{1,2}$/);
    }), runs);
  });
  it("never change the amount when regrouping a paste or a keystroke", () => {
    fc.assert(fc.property(typed, fc.boolean(), (text, dotMayBeDecimal) => {
      const parsed = parsePay(text);
      expect(parsePay(withDots(text))).toEqual(parsed);
      // A pasted whole amount gets the page's grouping; anything else stays as typed.
      expect(withDots(text)).toBe(Result.isSuccess(parsed) && !text.includes(",") ? groupDigits(String(parsed.success)) : text);
      if (Result.isSuccess(parsed)) expect(parsePay(groupWhileTyping(text, dotMayBeDecimal))).toEqual(parsed);
      expect(groupWhileTyping(groupWhileTyping(text, dotMayBeDecimal), dotMayBeDecimal)).toBe(groupWhileTyping(text, dotMayBeDecimal));
    }), runs);
  });
  it("leave a dot that may be a decimal point as typed, so it gets the hint instead of a hundredfold amount", () => {
    const decimal = fc.tuple(fc.integer({ min: 0, max: 1e9 }), fc.boolean(), fc.stringMatching(/^\d{0,2}$/))
      .map(([pesos, dots, after]) => `${dots ? groupDigits(String(pesos)) : String(pesos)}.${after}`);
    fc.assert(fc.property(decimal, (text) => {
      expect(groupWhileTyping(text, true)).toBe(text);
      expect(parsePay(text)).toEqual(Result.fail("invalid"));
    }), runs);
  });
  it("regroup any run of digits and dots into the amount its digits spell", () => {
    fc.assert(fc.property(fc.string({ unit: fc.constantFrom(..."0123456789."), maxLength: 16 }), fc.boolean(), (text, dotMayBeDecimal) => {
      const digits = text.replace(/\./g, "");
      fc.pre(/[1-9]/.test(digits) && Number(digits) <= 1e12);
      const grouped = groupDigits(String(Number(digits)));
      expect(parsePay(grouped)).toEqual(Result.succeed(Number(digits)));
      // Only a dot that may still be a decimal point waits; see the property above.
      expect(groupWhileTyping(text, dotMayBeDecimal)).toBe(dotMayBeDecimal && /\.\d{0,2}$/.test(text) ? text : grouped);
    }), runs);
  });
});
