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
const month = fc.integer({ min: FIRST_MONTH, max: LAST_MONTH }).map((index) => monthOf(index));
const monthPair = fc.uniqueArray(fc.integer({ min: FIRST_MONTH, max: LAST_MONTH }), { minLength: 2, maxLength: 2 })
  .map(([a, b]) => ({ thenMonth: monthOf(Math.min(a!, b!)), month: monthOf(Math.max(a!, b!)) }));
const unit = fc.constantFrom(...UNITS.map((item) => item.slug));
const count = fc.integer({ min: 0, max: 1_000_000 });

const shareResult: fc.Arbitrary<ShareResult> = fc.oneof(
  fc.record({ kind: fc.constantFrom("p" as const, "o" as const), unit, count, altCount: count, month }),
  fc.record({ kind: fc.constant("t" as const), unit, thenCount: count, nowCount: count }).chain((result) => monthPair.map((months) => ({ ...result, ...months }))),
);

// Mostly near-valid tokens, so accepted paths are common and non-canonical spellings of them get tried.
const segment = fc.oneof(
  fc.constantFrom("p", "o", "t", "a", "j", ...UNITS.map((item) => item.slug)),
  fc.integer({ min: -2, max: 1_000_002 }).map(String),
  month,
  fc.integer({ min: 0, max: 999_999 }).map((n) => String(n).padStart(6, "0")),
  fc.string({ unit: fc.constantFrom(..."0123456789+-.e x\n"), maxLength: 8 }),
  fc.string({ maxLength: 4 }),
);
const segments = fc.array(segment, { maxLength: 7 });
// A valid link with one segment swapped for any of the above: near misses, and other valid spellings.
const nearMiss = (valid: fc.Arbitrary<string[]>) => fc.tuple(valid, fc.nat(), segment).map(([parts, index, swap]) => parts.with(index % parts.length, swap));
const plan = fc.record({ people: fc.integer({ min: MIN_PEOPLE, max: MAX_PEOPLE }) }).chain((input) => monthPair.map((months) => ({ ...input, ...months })));
const game = fc.record({ score: fc.integer({ min: 0, max: GAME_ROUNDS }), total: fc.constant(GAME_ROUNDS), seed: fc.integer({ min: 0, max: MAX_SEED }), month });

describe("share link parsers", () => {
  it("decode what the pay-result encoder builds", () => {
    fc.assert(fc.property(shareResult, (result) => {
      const path = Option.getOrThrow(encodeSharePath(result));
      expect(decodeShareSegments(path.split("/").slice(2))).toEqual(Option.some(result));
    }), runs);
  });
  it("accept a pay-result path only in the one spelling the encoder builds", () => {
    const valid = shareResult.map((result) => Option.getOrThrow(encodeSharePath(result)).split("/").slice(2));
    fc.assert(fc.property(fc.oneof(segments, nearMiss(valid)), (parts) => {
      const decoded = decodeShareSegments(parts);
      if (Option.isSome(decoded)) expect(encodeSharePath(decoded.value)).toEqual(Option.some(`/c/${parts.join("/")}`));
    }), runs);
  });
  it("decode what the planner and game links build, and nothing else", () => {
    fc.assert(fc.property(plan, (input) => {
      expect(decodePlanSegments(planCardPath(input).split("/").slice(3))).toEqual(Option.some(input));
    }), runs);
    fc.assert(fc.property(game, (result) => {
      expect(decodeGameSegments(gameCardPath(result).split("/").slice(3))).toEqual(Option.some(result));
    }), runs);
    const near = fc.oneof(segments, nearMiss(plan.map((input) => planCardPath(input).split("/").slice(3))), nearMiss(game.map((result) => gameCardPath(result).split("/").slice(3))));
    fc.assert(fc.property(near, (parts) => {
      const planned = decodePlanSegments(parts);
      if (Option.isSome(planned)) expect(planCardPath(planned.value)).toBe(`/card/a/${parts.join("/")}`);
      const played = decodeGameSegments(parts);
      if (Option.isSome(played)) expect(gameCardPath(played.value)).toBe(`/card/j/${parts.join("/")}`);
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
  const space = fc.constantFrom("", " ", " ", "\t", "\n", "  ");
  // Whole pesos, mostly within the 10^12 cap and some around and past it, with or without thousands dots, with optional cents after a comma.
  const written = fc.record({
    pesos: fc.oneof(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 1e12 - 100, max: 1e12 + 100 }), fc.integer({ min: 0, max: 1e15 })),
    cents: fc.option(fc.stringMatching(/^\d{1,2}$/)),
    dots: fc.boolean(),
    sign: fc.constantFrom("", "$", "$ ", "$ "),
    before: space,
    after: space,
  });

  it("read back any amount the way it is written, and refuse zero and anything past the cap", () => {
    fc.assert(fc.property(written, ({ pesos, cents, dots, sign, before, after }) => {
      const text = `${before}${sign}${dots ? groupDigits(String(pesos)) : String(pesos)}${cents === null ? "" : `,${cents}`}${after}`;
      const value = Number(cents === null ? pesos : `${pesos}.${cents}`);
      expect(parsePay(text)).toEqual(value > 0 && value <= 1e12 ? Result.succeed(value) : Result.fail("invalid"));
    }), runs);
  });

  const typed = fc.string({ unit: fc.constantFrom(..."0123456789..,,$ -+e a"), maxLength: 18 });
  it("accept only a positive amount up to 10^12 written with digits, dots and one comma", () => {
    fc.assert(fc.property(typed, (text) => {
      const parsed = parsePay(text);
      if (Result.isFailure(parsed)) return;
      expect(parsed.success).toBeGreaterThan(0);
      expect(parsed.success).toBeLessThanOrEqual(1e12);
      expect(text.trim().replace(/^\$\s*/, "")).toMatch(/^[\d.]+(,\d{1,2})?$/);
    }), runs);
  });
  it("never change the amount when regrouping a paste or a keystroke", () => {
    fc.assert(fc.property(typed, fc.boolean(), (text, dotMayBeDecimal) => {
      const parsed = parsePay(text);
      expect(parsePay(withDots(text))).toEqual(parsed);
      if (Result.isSuccess(parsed)) expect(parsePay(groupWhileTyping(text, dotMayBeDecimal))).toEqual(parsed);
      expect(groupWhileTyping(groupWhileTyping(text, false), false)).toBe(groupWhileTyping(text, false));
    }), runs);
  });
});
