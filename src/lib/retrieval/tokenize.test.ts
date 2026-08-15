import { describe, test, expect } from "vitest";
import { tokenize } from "./tokenize";

describe("tokenize", () => {
  test("lowercases and drops punctuation", () => {
    expect(tokenize("The MAT, on!")).toEqual(["mat"]);
  });

  test("drops the filler that dominates a chat-style question", () => {
    expect(tokenize("can you tell me the optimal approach for sort colours")).toEqual([
      "optimal",
      "approach",
      "sort",
      "color",
    ]);
  });

  test("splits identifiers at camelCase and digit boundaries", () => {
    // The regression that started this: `sortColors` used to be one opaque token.
    expect(tokenize("void sortColors(int[] nums)")).toEqual([
      "void",
      "sort",
      "color",
      "int",
      "num",
    ]);
    expect(tokenize("HTTPServer LC75")).toEqual(["http", "server", "lc", "75"]);
  });

  test("normalizes British spellings to American", () => {
    expect(tokenize("colour behaviour favourite analyse")).toEqual([
      "color",
      "behavior",
      "favorite",
      "analyze",
    ]);
  });

  test("a British plural and an American singular reach the same token", () => {
    // "sort colours" must find a note about "Sort Colors".
    expect(tokenize("sort colours")).toEqual(tokenize("Sort Colors"));
  });

  test("leaves -our words that aren't British spellings alone", () => {
    expect(tokenize("four hours of your tour")).toEqual(["four", "hour", "tour"]);
  });

  test("stems plurals and verb endings to a shared root", () => {
    expect(tokenize("sorted sorting sorts sort")).toEqual(["sort", "sort", "sort", "sort"]);
    expect(tokenize("queries boxes classes")).toEqual(["query", "box", "class"]);
  });

  test("leaves short words and vowel-less stems intact", () => {
    // Stripping here would produce garbage stems ("ne", "r") that collide widely.
    expect(tokenize("need red bus")).toEqual(["need", "red", "bus"]);
  });

  test("passes numbers through untouched", () => {
    expect(tokenize("LC 75 / 2 pointers")).toEqual(["lc", "75", "2", "pointer"]);
  });

  test("returns an empty list for text with no alphanumerics", () => {
    expect(tokenize("--- *** ###")).toEqual([]);
  });
});
