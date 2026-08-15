/**
 * Lexical tokenizer for BM25.
 *
 * Four passes, each deliberately conservative so the ranking stays predictable
 * (and unit-testable). The same function runs over documents *and* queries, so
 * what matters most is that both sides normalize identically — a slightly
 * over-aggressive rule costs a little precision, but a *missing* rule costs the
 * match entirely.
 *
 *   1. **Split** on non-alphanumerics, and additionally at camelCase / digit
 *      boundaries. Notes about code are full of identifiers: without this,
 *      `sortColors` is the single opaque token `sortcolors` and never matches a
 *      query for "sort colors".
 *   2. **Lowercase.**
 *   3. **Normalize** spelling and inflection: British → American, then a light
 *      suffix stemmer. Without this, a note titled "Sort Colors" is invisible to
 *      the query "sort colours", and "sorted" never matches "sort".
 *   4. **Drop stopwords** (see {@link STOPWORDS}).
 *
 * `"The MAT sortColors() behaviour"` → `["mat","sort","color","behavior"]`
 */

/**
 * Words ending in `-our` that are *not* British spellings of `-or`. Without this
 * guard the rule would rewrite "hour" → "hor" and "four" → "for" (the latter
 * silently merging a number with a stopword).
 */
const OUR_EXCEPTIONS = new Set([
  "our",
  "four",
  "hour",
  "your",
  "tour",
  "pour",
  "sour",
  "flour",
  "scour",
  "dour",
  "devour",
  "detour",
  "contour",
  "velour",
]);

/**
 * British → American spelling. Only two rules, both high-yield and low-risk:
 * `-our` → `-or` (colour, behaviour, favourite) and `-yse` → `-yze` (analyse).
 *
 * Deliberately omitted: `-ise` → `-ize` and `-re` → `-er`. Their false-positive
 * sets are enormous ("promise", "advise", "precise"; "here", "score", "more"),
 * and unlike `-our` there's no short exception list that contains the damage.
 */
function anglicize(word: string): string {
  const our = /^(.+?)our(s|ed|ing|ful|less|ite|able|ably|ist|y)?$/.exec(word);
  // Test the exception against the *uninflected* form: "hours" must be caught by
  // the "hour" entry, since stemming hasn't run yet.
  if (our && !OUR_EXCEPTIONS.has(`${our[1]}our`)) {
    return `${our[1]}or${our[2] ?? ""}`;
  }
  if (word.length > 5 && word.endsWith("yse")) return `${word.slice(0, -3)}yze`;
  if (word.length > 6 && word.endsWith("ysed")) return `${word.slice(0, -4)}yzed`;
  return word;
}

const VOWEL_RE = /[aeiouy]/;

/**
 * A light suffix stemmer (roughly Porter's step 1, without the measure rules).
 *
 * Strips plurals and `-ed`/`-ing`, but only when the remaining stem is at least
 * three characters and still contains a vowel — that guard is what keeps short
 * words intact ("need" → "need", not "ne"; "red" → "red"). It over-stems some
 * words ("speed" → "spe"), which is harmless because queries are stemmed the
 * same way. Full Porter would be more correct but far less obvious to read.
 */
function stem(word: string): string {
  if (word.length <= 3 || !VOWEL_RE.test(word)) return word;

  const shorten = (n: number): string | null => {
    const stemmed = word.slice(0, -n);
    return stemmed.length >= 3 && VOWEL_RE.test(stemmed) ? stemmed : null;
  };

  if (word.endsWith("sses")) return word.slice(0, -2); // classes → class
  if (word.endsWith("ies")) return shorten(3) ? `${word.slice(0, -3)}y` : word; // queries → query
  if (/(?:ch|sh|ss|x|z)es$/.test(word)) return shorten(2) ?? word; // boxes → box
  if (word.endsWith("s") && !/(?:ss|us|is)$/.test(word)) return shorten(1) ?? word; // colors → color
  if (word.endsWith("ing")) return shorten(3) ?? word; // sorting → sort
  if (word.endsWith("ed")) return shorten(2) ?? word; // sorted → sort
  return word;
}

/**
 * Split one alphanumeric run at camelCase, ACRONYMWord, and letter/digit
 * boundaries: `sortColors` → `sort Colors`, `HTTPServer` → `HTTP Server`,
 * `LC75` → `LC 75`.
 */
function splitIdentifier(run: string): string[] {
  return run
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([A-Za-z])([0-9])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2")
    .split(" ");
}

/**
 * Function words and conversational filler, dropped from both documents and
 * queries.
 *
 * BM25's IDF is supposed to make this unnecessary — and on a web-scale corpus it
 * does. A personal vault is not web-scale: at ~100 chunks, a filler word that
 * happens to appear in exactly one chunk gets a *high* IDF and outscores the
 * terms the user actually cares about. That's how "can you tell me the optimal
 * approach for sort colours" ranked a note on Majority Element first. Chat-style
 * questions are mostly filler, so this list is what keeps the lexical signal
 * pointed at the content words.
 *
 * Listed in stemmed form, since filtering happens after normalization.
 */
const STOPWORDS = new Set([
  "a", "about", "all", "also", "am", "an", "and", "any", "are", "as", "at",
  "be", "been", "but", "by", "can", "could", "did", "do", "doe", "for", "from",
  "get", "give", "had", "has", "have", "he", "her", "here", "him", "his", "how",
  "i", "if", "in", "into", "is", "it", "its", "just", "let", "like", "may",
  "me", "might", "more", "most", "much", "must", "my", "of", "on", "one",
  "only", "or", "other", "our", "out", "over", "own", "please", "put", "said",
  "same", "say", "she", "should", "so", "some", "such", "tell", "than", "that",
  "the", "their", "them", "then", "there", "these", "they", "this", "those",
  "to", "too", "us", "use", "very", "want", "was", "we", "were", "what", "when",
  "where", "which", "while", "who", "why", "will", "with", "would", "you",
  "your",
]);

export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const run of text.match(/[A-Za-z0-9]+/g) ?? []) {
    for (const part of splitIdentifier(run)) {
      if (!part) continue;
      const lower = part.toLowerCase();
      // Digits carry no spelling or inflection — pass them through untouched.
      const token = /^[0-9]+$/.test(lower) ? lower : stem(anglicize(lower));
      if (!STOPWORDS.has(token)) tokens.push(token);
    }
  }
  return tokens;
}
