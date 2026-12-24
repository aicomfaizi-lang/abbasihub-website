/**
 * Safe rich-text HTML sanitizer and AST parser for Admin-edited footer content.
 * Preserves exact inline styles (color, background-color, font-size, font-weight,
 * font-style, text-decoration, text-align) while strictly stripping scripts,
 * event handlers, disallowed tags, and dangerous CSS values.
 *
 * Works identically in browser and Node.js without external DOM dependencies.
 */

export interface SafeStyleMap {
  color?: string;
  backgroundColor?: string;
  fontSize?: string;
  fontWeight?: string;
  fontStyle?: string;
  textDecoration?: string;
  textAlign?: 'left' | 'center' | 'right';
}

export interface SafeTextNode {
  type: 'text';
  text: string;
}

export interface SafeBrNode {
  type: 'br';
}

export interface SafeElementNode {
  type: 'element';
  tag: 'span' | 'strong' | 'em' | 'u' | 'p' | 'div';
  style: SafeStyleMap;
  children: SafeHtmlNode[];
}

export type SafeHtmlNode = SafeTextNode | SafeBrNode | SafeElementNode;

const ALLOWED_TAGS = new Set([
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'p',
  'div',
  'br',
  'font',
]);

const NAMED_COLORS = new Set([
  'black',
  'white',
  'red',
  'blue',
  'green',
  'yellow',
  'orange',
  'purple',
  'pink',
  'gray',
  'grey',
  'silver',
  'gold',
  'navy',
  'teal',
  'cyan',
  'lime',
  'maroon',
  'olive',
  'aqua',
  'fuchsia',
  'brown',
  'coral',
  'crimson',
  'darkblue',
  'darkgreen',
  'darkred',
  'gold',
  'lightblue',
  'lightgray',
  'lightgrey',
  'lightgreen',
  'lightyellow',
  'skyblue',
  'slateblue',
  'slategray',
  'tomato',
  'turquoise',
  'violet',
  'transparent',
  'inherit',
]);

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR_RE =
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;
const HSL_COLOR_RE =
  /^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;
const FONT_SIZE_RE = /^(\d{1,2}(?:\.\d+)?)(px|em|rem|%)$/i;

export function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, '\u00A0')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 1114111 ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 32 && n <= 1114111 ? String.fromCodePoint(n) : '';
    })
    .replace(/&amp;/gi, '&');
}

export function sanitizeCssColor(raw?: string | null): string | undefined {
  const val = String(raw || '').trim();
  if (!val) return undefined;
  const lower = val.toLowerCase();
  if (
    lower.includes('url(') ||
    lower.includes('expression(') ||
    lower.includes('javascript:') ||
    lower.includes(';')
  ) {
    return undefined;
  }
  if (HEX_COLOR_RE.test(val) || RGB_COLOR_RE.test(val) || HSL_COLOR_RE.test(val)) {
    return val;
  }
  if (NAMED_COLORS.has(lower)) {
    return lower;
  }
  return undefined;
}

function sanitizeFontSize(raw?: string | null): string | undefined {
  const val = String(raw || '').trim().toLowerCase();
  const match = FONT_SIZE_RE.exec(val);
  if (!match) return undefined;
  const num = parseFloat(match[1]);
  const unit = match[2];
  if (!Number.isFinite(num) || num <= 0) return undefined;
  if (unit === 'px') {
    const clamped = Math.min(48, Math.max(10, Math.round(num)));
    return `${clamped}px`;
  }
  if (unit === 'em' || unit === 'rem') {
    const clamped = Math.min(3, Math.max(0.6, Math.round(num * 100) / 100));
    return `${clamped}${unit}`;
  }
  const clampedPct = Math.min(300, Math.max(60, Math.round(num)));
  return `${clampedPct}%`;
}

function sanitizeStyleString(rawStyle: string): SafeStyleMap {
  const result: SafeStyleMap = {};
  if (!rawStyle) return result;
  const declarations = rawStyle.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!val) continue;

    switch (prop) {
      case 'color': {
        const c = sanitizeCssColor(val);
        if (c) result.color = c;
        break;
      }
      case 'background-color':
      case 'background': {
        const bg = sanitizeCssColor(val);
        if (bg) result.backgroundColor = bg;
        break;
      }
      case 'font-size': {
        const fs = sanitizeFontSize(val);
        if (fs) result.fontSize = fs;
        break;
      }
      case 'font-weight': {
        const lower = val.toLowerCase();
        if (
          lower === 'bold' ||
          lower === 'normal' ||
          lower === 'bolder' ||
          lower === 'lighter' ||
          /^[1-9]00$/.test(lower)
        ) {
          result.fontWeight = lower;
        }
        break;
      }
      case 'font-style': {
        const lower = val.toLowerCase();
        if (lower === 'italic' || lower === 'normal') {
          result.fontStyle = lower;
        }
        break;
      }
      case 'text-decoration':
      case 'text-decoration-line': {
        const lower = val.toLowerCase();
        if (lower.includes('underline')) {
          result.textDecoration = 'underline';
        } else if (lower.includes('line-through')) {
          result.textDecoration = 'line-through';
        } else if (lower === 'none') {
          result.textDecoration = 'none';
        }
        break;
      }
      case 'text-align': {
        const lower = val.toLowerCase();
        if (lower === 'left' || lower === 'center' || lower === 'right') {
          result.textAlign = lower;
        }
        break;
      }
      default:
        break;
    }
  }
  return result;
}

function serializeStyleMap(style: SafeStyleMap): string {
  const parts: string[] = [];
  if (style.color) parts.push(`color: ${style.color}`);
  if (style.backgroundColor) parts.push(`background-color: ${style.backgroundColor}`);
  if (style.fontSize) parts.push(`font-size: ${style.fontSize}`);
  if (style.fontWeight) parts.push(`font-weight: ${style.fontWeight}`);
  if (style.fontStyle) parts.push(`font-style: ${style.fontStyle}`);
  if (style.textDecoration) parts.push(`text-decoration: ${style.textDecoration}`);
  if (style.textAlign) parts.push(`text-align: ${style.textAlign}`);
  return parts.join('; ');
}

function extractAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrString)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeBasicEntities(rawVal);
  }
  return attrs;
}

function mapLegacyFontSizeAttr(sizeAttr?: string): string | undefined {
  const map: Record<string, string> = {
    '1': '10px',
    '2': '13px',
    '3': '16px',
    '4': '18px',
    '5': '24px',
    '6': '32px',
    '7': '42px',
  };
  return sizeAttr ? map[sizeAttr.trim()] : undefined;
}

const SKIP_CONTENT_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'noscript', 'textarea']);

/**
 * Parses HTML into a safe, allowlisted tree of formatting nodes.
 */
export function parseSanitizedHtmlToNodes(input?: string | null): SafeHtmlNode[] {
  const raw = String(input || '');
  if (!raw) return [];

  // Fast path if input has no tags
  if (!raw.includes('<')) {
    return [{ type: 'text', text: decodeBasicEntities(raw) }];
  }

  const root: SafeElementNode = { type: 'element', tag: 'span', style: {}, children: [] };
  const stack: SafeElementNode[] = [root];
  let skippingTag: string | null = null;

  const tokenRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^"'<>]|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(raw)) !== null) {
    if (match.index > lastIndex && !skippingTag) {
      const textChunk = raw.slice(lastIndex, match.index);
      if (textChunk) {
        stack[stack.length - 1].children.push({
          type: 'text',
          text: decodeBasicEntities(textChunk),
        });
      }
    }
    lastIndex = tokenRe.lastIndex;

    const full = match[0];
    if (full.startsWith('<!--')) continue;

    const isClosing = match[1] === '/';
    const rawTag = match[2].toLowerCase();
    const attrStr = match[3] || '';
    const isSelfClosing = match[4] === '/' || rawTag === 'br';

    if (skippingTag) {
      if (isClosing && rawTag === skippingTag) {
        skippingTag = null;
      }
      continue;
    }

    if (!isClosing && SKIP_CONTENT_TAGS.has(rawTag)) {
      if (!isSelfClosing) skippingTag = rawTag;
      continue;
    }

    if (!ALLOWED_TAGS.has(rawTag)) {
      continue;
    }

    if (rawTag === 'br') {
      if (!isClosing) {
        stack[stack.length - 1].children.push({ type: 'br' });
      }
      continue;
    }

    if (isClosing) {
      // Pop up to the matching normalized tag (never pop root)
      const normalized =
        rawTag === 'b'
          ? 'strong'
          : rawTag === 'i'
          ? 'em'
          : rawTag === 'font'
          ? 'span'
          : (rawTag as SafeElementNode['tag']);
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === normalized) {
          stack.splice(i);
          break;
        }
      }
      continue;
    }

    const attrs = extractAttributes(attrStr);
    const style = sanitizeStyleString(attrs.style || '');

    // Convert legacy <font color="..." size="..."> tags generated by execCommand
    if (rawTag === 'font') {
      const c = sanitizeCssColor(attrs.color);
      if (c && !style.color) style.color = c;
      const fs = mapLegacyFontSizeAttr(attrs.size);
      if (fs && !style.fontSize) style.fontSize = fs;
    }

    // Honor align attribute generated by some browsers on block tags
    if ((rawTag === 'div' || rawTag === 'p') && attrs.align) {
      const align = attrs.align.toLowerCase();
      if (align === 'left' || align === 'center' || align === 'right') {
        style.textAlign = align;
      }
    }

    const tag: SafeElementNode['tag'] =
      rawTag === 'b'
        ? 'strong'
        : rawTag === 'i'
        ? 'em'
        : rawTag === 'font'
        ? 'span'
        : (rawTag as SafeElementNode['tag']);

    const node: SafeElementNode = {
      type: 'element',
      tag,
      style,
      children: [],
    };
    stack[stack.length - 1].children.push(node);
    if (!isSelfClosing) {
      stack.push(node);
    }
  }

  if (lastIndex < raw.length && !skippingTag) {
    const trailing = raw.slice(lastIndex);
    if (trailing) {
      stack[stack.length - 1].children.push({
        type: 'text',
        text: decodeBasicEntities(trailing),
      });
    }
  }

  return root.children;
}

function serializeNodesToHtml(nodes: SafeHtmlNode[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      out += escapeHtml(node.text);
    } else if (node.type === 'br') {
      out += '<br />';
    } else {
      const inner = serializeNodesToHtml(node.children);
      const styleStr = serializeStyleMap(node.style);
      if (node.tag === 'span' && !styleStr) {
        out += inner;
      } else if (styleStr) {
        out += `<${node.tag} style="${escapeHtml(styleStr)}">${inner}</${node.tag}>`;
      } else {
        out += `<${node.tag}>${inner}</${node.tag}>`;
      }
    }
  }
  return out;
}

/**
 * Sanitizes rich HTML for saving in Firestore while strictly preserving
 * all safe inline styles (color, background-color, font-size, bold, italic,
 * underline, text-align).
 */
export function sanitizeFooterRichHtml(input?: string | null, maxLen = 4000): string {
  const nodes = parseSanitizedHtmlToNodes(input);
  const serialized = serializeNodesToHtml(nodes).trim();
  if (serialized.length <= maxLen) return serialized;
  return stripHtmlToPlainText(serialized).slice(0, maxLen);
}

/**
 * Converts rich HTML back to plain text (for aria-labels or fallback display).
 */
export function stripHtmlToPlainText(input?: string | null): string {
  const nodes = parseSanitizedHtmlToNodes(input);
  const collect = (list: SafeHtmlNode[]): string =>
    list
      .map((node) => {
        if (node.type === 'text') return node.text;
        if (node.type === 'br') return ' ';
        return collect(node.children);
      })
      .join('');
  return collect(nodes).replace(/\s+/g, ' ').trim();
}

export function hasRichHtmlMarkup(input?: string | null): boolean {
  return /<[a-z][\s\S]*>/i.test(String(input || ''));
}

export function hasBlockAlignment(html?: string | null): 'left' | 'center' | 'right' | undefined {
  const nodes = parseSanitizedHtmlToNodes(html);
  for (const node of nodes) {
    if (node.type === 'element' && node.style.textAlign) {
      return node.style.textAlign;
    }
  }
  return undefined;
}
