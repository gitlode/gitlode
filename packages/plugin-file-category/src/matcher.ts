import { Buffer } from "node:buffer";

export type PathMatcher = (path: readonly string[]) => boolean;

const STAR = Symbol("star");
type MatchPart = typeof STAR | ((item: string) => boolean);
const matchAny = () => true;

// Git's named bracket classes are ASCII, even when paths contain UTF-8 bytes.
const POSIX_CLASSES: ReadonlyMap<string, RegExp> = new Map([
  ["alnum", /[A-Za-z0-9]/],
  ["alpha", /[A-Za-z]/],
  ["blank", /[ \t]/],
  ["cntrl", /[\x00-\x1f\x7f]/],
  ["digit", /[0-9]/],
  ["graph", /[\x21-\x7e]/],
  ["lower", /[a-z]/],
  ["print", /[\x20-\x7e]/],
  ["punct", /[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/],
  ["space", /[ \t\n\v\f\r]/],
  ["upper", /[A-Z]/],
  ["xdigit", /[0-9A-Fa-f]/],
]);

export function pathSegments(path: string): readonly string[] {
  return asBytes(path).split("/");
}

export function compilePattern(pattern: string): PathMatcher {
  if (pattern.endsWith("/")) {
    throw new SyntaxError(
      'Patterns must not end in "/". Use "api/**" for a root directory or "**/api/**" for directories at any depth.',
    );
  }
  if (pattern.startsWith("!")) {
    throw new SyntaxError(
      'Patterns must not start with an unescaped "!". Escape a literal "!" with "\\".',
    );
  }

  const bytes = asBytes(pattern.startsWith("/") ? pattern.slice(1) : pattern);
  if (!pattern.includes("/")) {
    const { parts } = compileSegment(bytes, 0);
    return (path) => matches(parts, path.at(-1) ?? "");
  }

  const segments: MatchPart[] = [];
  for (let start = 0; ;) {
    const { parts, end } = compileSegment(bytes, start);
    const escapedSlash = bytes[end] === "\\";
    const atEnd = end === bytes.length;
    const globstar = parts.length === 1 && parts[0] === STAR && bytes[start + 1] === "*";
    if (globstar) {
      // A trailing globstar needs a descendant. Git also requires a slash when
      // the separator after a globstar is escaped.
      if (atEnd || escapedSlash) {
        segments.push(matchAny);
      }
      segments.push(STAR);
    } else {
      segments.push((segment) => matches(parts, segment));
    }
    if (atEnd) {
      break;
    }
    start = end + (escapedSlash ? 2 : 1);
  }
  return (path) => matches(segments, path);
}

function asBytes(value: string): string {
  // A Latin-1 string preserves one string index per UTF-8 byte.
  return Buffer.from(value, "utf8").toString("latin1");
}

function compileSegment(pattern: string, start: number) {
  const parts: MatchPart[] = [];
  let end = start;
  for (; end < pattern.length; end++) {
    const item = pattern.charAt(end);
    if (item === "/" || (item === "\\" && pattern[end + 1] === "/")) {
      break;
    }

    switch (item) {
      case "*":
        parts.push(STAR);
        while (pattern[end + 1] === "*") {
          end++;
        }
        break;
      case "?":
        parts.push(matchAny);
        break;
      case "[": {
        const characterClass = compileCharacterClass(pattern, end + 1);
        parts.push(characterClass.match);
        end = characterClass.end;
        break;
      }
      default: {
        const literal = item === "\\" ? pattern[++end] : item;
        if (literal === undefined) {
          throw new SyntaxError("Dangling escape.");
        }
        parts.push((byte) => byte === literal);
      }
    }
  }
  return { parts, end };
}

function compileCharacterClass(pattern: string, start: number) {
  const included = new Uint8Array(256);
  const negated = pattern[start] === "!" || pattern[start] === "^";
  let index = negated ? start + 1 : start;
  let previous = -1;

  // A closing bracket in the first position (after any negation) is literal.
  do {
    const item = pattern[index];
    if (item === undefined) {
      throw new SyntaxError("Unclosed bracket class.");
    }
    if (item === "[" && pattern[index + 1] === ":") {
      const end = pattern.indexOf("]", index + 2);
      if (end === -1) {
        throw new SyntaxError("Unclosed bracket class.");
      }
      if (pattern[end - 1] === ":") {
        const name = pattern.slice(index + 2, end - 1);
        const namedClass = POSIX_CLASSES.get(name);
        if (!namedClass) {
          throw new SyntaxError(`Unknown POSIX character class "${name}".`);
        }
        for (let byte = 0; byte < 128; byte++) {
          if (namedClass.test(String.fromCharCode(byte))) {
            included[byte] = 1;
          }
        }
        previous = -1;
        index = end + 1;
        continue;
      }
    }
    const isRange =
      item === "-" && previous !== -1 && index + 1 < pattern.length && pattern[index + 1] !== "]";
    if (isRange) {
      index++;
    }
    if (pattern[index] === "\\") {
      index++;
    }
    const byte = pattern.charCodeAt(index);
    if (Number.isNaN(byte)) {
      throw new SyntaxError("Dangling escape in bracket class.");
    }
    if (isRange) {
      if (byte < previous) {
        throw new SyntaxError("Descending range in bracket class.");
      }
      included.fill(1, previous, byte + 1);
      previous = -1;
    } else {
      included[byte] = 1;
      previous = byte;
    }
    index++;
  } while (pattern[index] !== "]");

  return {
    match: (byte: string) => (included[byte.charCodeAt(0)] === 1) !== negated,
    end: index,
  };
}

function matches(parts: readonly MatchPart[], input: readonly string[] | string): boolean {
  let partIndex = 0;
  let inputIndex = 0;
  let lastStar = -1;
  let starEnd = 0;

  // Each star has the same span within this sequence (bytes or path segments).
  // The latest star can absorb skipped items without rechecking earlier stars.
  while (inputIndex < input.length) {
    const part = parts[partIndex];
    const item = input[inputIndex];
    if (part === STAR) {
      lastStar = partIndex++;
      starEnd = inputIndex;
    } else if (part && item !== undefined && part(item)) {
      partIndex++;
      inputIndex++;
    } else if (lastStar !== -1) {
      partIndex = lastStar + 1;
      inputIndex = ++starEnd;
    } else {
      return false;
    }
  }
  while (parts[partIndex] === STAR) {
    partIndex++;
  }
  return partIndex === parts.length;
}
