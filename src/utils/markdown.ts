const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const SAFE_MEDIA_PROTOCOLS = new Set(['http:', 'https:']);

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export interface SanitizeUrlOptions {
  allowMailto?: boolean;
}

/**
 * Validate and normalize an external URL against a strict protocol allowlist.
 * Returns an empty string for disallowed protocols, relative paths, or invalid URLs.
 */
export function sanitizeMarkdownUrl(
  rawUrl?: string | null,
  options: SanitizeUrlOptions = {},
): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlCharacters(trimmed)) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }

  const allowed = options.allowMailto === false ? SAFE_MEDIA_PROTOCOLS : SAFE_LINK_PROTOCOLS;
  if (!allowed.has(parsed.protocol)) return '';

  return parsed.href;
}

export function isSafeExternalUrl(rawUrl?: string | null): boolean {
  return sanitizeMarkdownUrl(rawUrl, { allowMailto: true }) !== '';
}

function replaceInlineLinksAndImages(input: string): string {
  let result = '';
  let index = 0;

  while (index < input.length) {
    const isImage = input[index] === '!' && input[index + 1] === '[';
    const isLink = input[index] === '[';

    if (!isImage && !isLink) {
      result += input[index];
      index += 1;
      continue;
    }

    const labelStart = isImage ? index + 2 : index + 1;
    let cursor = labelStart;
    let bracketDepth = 1;

    while (cursor < input.length && bracketDepth > 0) {
      if (input[cursor] === '\\' && cursor + 1 < input.length) {
        cursor += 2;
        continue;
      }
      if (input[cursor] === '[') bracketDepth += 1;
      else if (input[cursor] === ']') bracketDepth -= 1;
      cursor += 1;
    }

    if (bracketDepth !== 0) {
      result += input[index];
      index += 1;
      continue;
    }

    const labelEnd = cursor - 1;
    const label = input.slice(labelStart, labelEnd);

    // Inline syntax: [label](destination) or ![alt](destination)
    if (input[cursor] === '(') {
      let urlCursor = cursor + 1;
      let parenDepth = 1;
      while (urlCursor < input.length && parenDepth > 0) {
        if (input[urlCursor] === '\\' && urlCursor + 1 < input.length) {
          urlCursor += 2;
          continue;
        }
        if (input[urlCursor] === '(') parenDepth += 1;
        else if (input[urlCursor] === ')') parenDepth -= 1;
        urlCursor += 1;
      }

      if (parenDepth === 0) {
        result += replaceInlineLinksAndImages(label);
        index = urlCursor;
        continue;
      }
    }

    // Reference syntax: [label][ref] or ![alt][ref]
    if (input[cursor] === '[') {
      const refEnd = input.indexOf(']', cursor + 1);
      if (refEnd !== -1) {
        result += replaceInlineLinksAndImages(label);
        index = refEnd + 1;
        continue;
      }
    }

    result += input[index];
    index += 1;
  }

  return result;
}

function stripLineBlockPrefixes(line: string): string {
  let current = line;
  let previous = '';

  while (current !== previous) {
    previous = current;
    // Blockquote prefix
    current = current.replace(/^ {0,3}>\s?/, '');
    // ATX heading prefix + optional closing hashes
    current = current.replace(/^ {0,3}#{1,6}\s+/, '').replace(/\s+#+\s*$/, '');
    // GFM task list item prefix
    current = current.replace(/^ {0,3}(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+/, '');
    // Unordered list prefix
    current = current.replace(/^ {0,3}[-*+]\s+/, '');
    // Ordered list prefix
    current = current.replace(/^ {0,3}\d+[.)]\s+/, '');
  }

  return current;
}

function isTableDelimiterRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  return /^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed) ||
    /^\|\s*:?-{3,}:?\s*\|$/.test(trimmed);
}

function stripTableRow(line: string): string {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return line;
  if (!(trimmed.startsWith('|') || trimmed.endsWith('|') || /\s\|\s/.test(trimmed))) {
    return line;
  }
  return trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * Convert Markdown / GFM content into clean plain text suitable for single-line previews.
 */
export function stripMarkdown(text: string): string {
  if (!text) return '';

  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const processedLines: string[] = [];
  let activeFence: { char: '`' | '~'; length: number } | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Detect opening / closing code fences
    const fenceMatch = rawLine.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const char = marker[0] as '`' | '~';
      const rest = fenceMatch[2].trim();

      if (!activeFence) {
        // CommonMark: backtick info strings cannot contain backticks
        if (char === '~' || !rest.includes('`')) {
          activeFence = { char, length: marker.length };
          continue;
        }
      } else if (char === activeFence.char && marker.length >= activeFence.length && rest === '') {
        activeFence = null;
        continue;
      }
    }

    if (activeFence) {
      if (trimmed) processedLines.push(trimmed);
      continue;
    }

    // Reference-style link definitions: [id]: https://...
    if (/^ {0,3}\[[^\]]+\]:\s*\S+/.test(rawLine)) {
      continue;
    }

    // Horizontal rules / thematic breaks and Setext heading underlines
    if (/^ {0,3}(?:[-*_]\s*){3,}$/.test(trimmed) || /^ {0,3}={2,}\s*$/.test(trimmed)) {
      continue;
    }

    // GFM table delimiter row
    if (isTableDelimiterRow(rawLine)) {
      continue;
    }

    let line = stripLineBlockPrefixes(rawLine);
    line = stripTableRow(line);

    // Protect inline code spans so emphasis stripping never mutates code tokens
    const protectedTokens: string[] = [];
    const protect = (value: string) => {
      const token = `\uE000TOK${protectedTokens.length}\uE001`;
      protectedTokens.push(value);
      return token;
    };

    line = line.replace(/(`+)([\s\S]*?)\1/g, (_match, _ticks: string, content: string) =>
      protect(content.trim()),
    );

    // Protect backslash-escaped Markdown punctuation so it is never parsed as syntax
    line = line.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_match, escaped: string) =>
      protect(escaped),
    );

    // Images & links
    line = replaceInlineLinksAndImages(line);

    // Autolinks: <https://example.com> or <mailto:a@b.com> or <a@b.com>
    line = line.replace(/<((?:https?:\/\/|mailto:)[^>\s]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/gi, '$1');

    // Strikethrough & emphasis (two passes for nested combinations like **_text_**)
    for (let pass = 0; pass < 2; pass += 1) {
      line = line
        .replace(/~~(?!\s)([^~]*?\S)~~/g, '$1')
        .replace(/\*\*\*(?!\s)([^*]*?\S)\*\*\*/g, '$1')
        .replace(/(^|[^\w])___(?!\s)([^_]*?\S)___(?=$|[^\w])/g, '$1$2')
        .replace(/\*\*(?!\s)([^*]*?\S)\*\*/g, '$1')
        .replace(/(^|[^\w])__(?!\s)([^_]*?\S)__(?=$|[^\w])/g, '$1$2')
        .replace(/\*(?!\s)([^*\n]*?\S)\*/g, '$1')
        .replace(/(^|[^\w])_(?!\s)([^_\n]*?\S)_(?=$|[^\w])/g, '$1$2');
    }

    // Restore inline code spans and unescaped punctuation
    line = line.replace(/\uE000TOK(\d+)\uE001/g, (_match, idx: string) => protectedTokens[Number(idx)] ?? '');

    if (line.trim()) {
      processedLines.push(line.trim());
    }
  }

  return processedLines.join(' ').replace(/\s+/g, ' ').trim();
}
