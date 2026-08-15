import { describe, test, expect } from "vitest";
import { buildIndexText, documentTitle, frontmatterKeywords } from "./indexText";
import { tokenize } from "./tokenize";

describe("documentTitle", () => {
  test("strips directories and the extension", () => {
    expect(documentTitle("PERSONAL/SDE-191/LC-75-Sort-Colors.md")).toBe("LC-75-Sort-Colors");
    expect(documentTitle("Books/SICP.pdf")).toBe("SICP");
  });
});

describe("frontmatterKeywords", () => {
  test("flattens scalars and arrays into key: value strings", () => {
    expect(
      frontmatterKeywords({
        tags: ["dsa", "arrays"],
        difficulty: "Medium",
        leetcode: 75,
      }),
    ).toEqual(["tags: dsa, arrays", "difficulty: Medium", "leetcode: 75"]);
  });

  test("skips values that aren't worth the tokens", () => {
    expect(frontmatterKeywords({ nested: { a: 1 }, empty: "", missing: null, ok: "yes" })).toEqual([
      "ok: yes",
    ]);
  });

  test("caps sprawling frontmatter so it can't crowd out the chunk", () => {
    const keywords = frontmatterKeywords({ a: "x".repeat(150), b: "y".repeat(150) });
    expect(keywords).toHaveLength(1);
  });
});

describe("buildIndexText", () => {
  const text = "We will be using the Dutch National Flag Algorithm.";

  test("prepends title, heading breadcrumb, and keywords", () => {
    const indexText = buildIndexText(
      {
        title: "LC-75-Sort-Colors",
        headingPath: ["LC 75 — Sort Colors", "Optimal Approach"],
        keywords: ["pattern: Dutch National Flag Algorithm"],
      },
      text,
    );
    expect(indexText).toBe(
      "LC-75-Sort-Colors › LC 75 — Sort Colors › Optimal Approach\n" +
        "pattern: Dutch National Flag Algorithm\n" +
        text,
    );
  });

  test("the header makes a topic-free chunk findable by its note's title", () => {
    // The bug this exists to prevent: the chunk's own prose says nothing about
    // sorting colors, so without the header it is unreachable by that query.
    const tokens = tokenize(
      buildIndexText(
        { title: "LC-75-Sort-Colors", headingPath: ["Optimal Approach"] },
        text,
      ),
    );
    expect(tokens).toContain("sort");
    expect(tokens).toContain("color");
    expect(tokenize(text)).not.toContain("color");
  });

  test("adds the page number for book chunks", () => {
    const indexText = buildIndexText({ title: "SICP", headingPath: ["Chapter 3"], page: 42 }, "…");
    expect(indexText.split("\n")[0]).toBe("SICP › Chapter 3 › p.42");
  });

  test("omits empty header parts rather than leaving stray separators", () => {
    expect(buildIndexText({ title: "Notes", headingPath: [] }, "body")).toBe("Notes\nbody");
  });
});
