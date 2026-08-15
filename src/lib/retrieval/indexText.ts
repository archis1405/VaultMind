/**
 * Contextual index text — what a chunk looks like *to the retriever*.
 *
 * A chunk's raw text is the right thing to show a human and to hand the LLM, but
 * it is the wrong thing to index. Markdown chunking splits a note at heading
 * boundaries, so a section carries its own heading and nothing else: the chunk
 * under `# LC 75 — Sort Colors` › `## Optimal Approach` is indexed as text that
 * begins "## Optimal Approach" and never mentions sort, colors, or LC 75 again.
 * Every note in a well-structured vault has an "Optimal Approach" section, so
 * both BM25 and the embedding see a pile of near-identical, topic-free passages
 * and retrieval degenerates into a coin flip.
 *
 * The fix is standard contextual retrieval: prepend the chunk's provenance —
 * document title, full heading breadcrumb, page, and frontmatter keywords — to
 * the text that gets embedded and lexically indexed, while leaving the displayed
 * `text` untouched. Every chunk then carries its topic, whatever section it came
 * from.
 *
 * Keep {@link INDEX_FORMAT_VERSION} in step with any change to the header shape:
 * the store compares it against the persisted index and forces a full rebuild on
 * a mismatch, because stale embeddings were computed from different input text.
 */

export const INDEX_FORMAT_VERSION = 2;

/** Provenance for one chunk, used to build its index header. */
export interface ChunkContext {
  /** Document title — a note's file name or a book's, without the extension. */
  title: string;
  /** Heading breadcrumb within the document, root first. */
  headingPath: string[];
  /** Document-level keywords (see {@link frontmatterKeywords}). */
  keywords?: string[];
  /** 1-based page number, for book chunks. */
  page?: number;
}

/** Cap on the keyword line, so a note with sprawling frontmatter can't crowd out its own text. */
const MAX_KEYWORD_CHARS = 200;

/** File name without directories or a markdown/pdf extension. */
export function documentTitle(path: string): string {
  return path.split("/").pop()?.replace(/\.(md|markdown|pdf)$/i, "") ?? path;
}

/** Render one frontmatter value as a flat string, or null if it isn't indexable. */
function renderValue(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    const parts = value.map(renderValue).filter((v): v is string => v !== null);
    return parts.length > 0 ? parts.join(", ") : null;
  }
  return null; // nested objects, null, dates — not worth the tokens
}

/**
 * Flatten YAML frontmatter into `key: value` strings for indexing.
 *
 * Frontmatter is where a note keeps the labels its prose assumes you already
 * know — `pattern: Dutch National Flag Algorithm`, `tags: [arrays, two-pointers]`.
 * It's stripped before chunking, so without this it never reaches the index at all.
 */
export function frontmatterKeywords(frontmatter: Record<string, unknown>): string[] {
  const out: string[] = [];
  let budget = MAX_KEYWORD_CHARS;
  for (const [key, value] of Object.entries(frontmatter)) {
    const rendered = renderValue(value);
    if (rendered === null) continue;
    const entry = `${key}: ${rendered}`;
    if (entry.length > budget) break;
    budget -= entry.length;
    out.push(entry);
  }
  return out;
}

/**
 * Build the text to embed and lexically index for one chunk: a provenance
 * header, an optional keyword line, then the chunk's own text.
 *
 *     LC-75-Sort-Colors › LC 75 — Sort Colors › Optimal Approach
 *     tags: dsa, leetcode, arrays, two-pointers · pattern: Dutch National Flag Algorithm
 *
 *     ## Optimal Approach
 *     We will be using the Dutch National Flag Algorithm...
 */
export function buildIndexText(context: ChunkContext, text: string): string {
  const crumbs = [context.title, ...context.headingPath].filter((c) => c && c.trim().length > 0);
  if (context.page !== undefined) crumbs.push(`p.${context.page}`);

  const header = crumbs.join(" › ");
  const keywords = (context.keywords ?? []).join(" · ");

  return [header, keywords, text].filter((part) => part.length > 0).join("\n");
}
