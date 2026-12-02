import { describe, expect, it } from "vitest";
import { money, parseMoney } from "./format";

describe("money", () => {
  it("formatea millones y miles", () => {
    expect(money(1482857)).toBe("1,48 M€");
    expect(money(834286)).toBe("834 mil €");
    expect(money(-50000)).toBe("−50 mil €");
  });
});

describe("parseMoney", () => {
  it.each([
    ["5.000.000", 5_000_000],
    ["5000000", 5_000_000],
    ["1,25 M", 1_250_000],
    ["1,25M€", 1_250_000],
    ["800 mil", 800_000],
    ["800k", 800_000],
    ["2 millones", 2_000_000],
    ["", null],
    ["abc", null],
  ])("%s -> %s", (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });
});
