import React, { useMemo } from 'react';
import { parseSanitizedHtmlToNodes, SafeHtmlNode } from '../lib/richTextHtml';

interface SafeStyledHtmlProps {
  html?: string | null;
  fallback?: string;
  className?: string;
  as?: 'span' | 'div' | 'p' | 'h4';
}

function renderNode(node: SafeHtmlNode, key: string): React.ReactNode {
  if (node.type === 'text') return node.text;
  if (node.type === 'br') return <br key={key} />;

  const style: React.CSSProperties = {};
  if (node.style.color) style.color = node.style.color;
  if (node.style.backgroundColor) {
    style.backgroundColor = node.style.backgroundColor;
    style.borderRadius = '2px';
    style.padding = '0 2px';
  }
  if (node.style.fontSize) style.fontSize = node.style.fontSize;
  if (node.style.fontWeight) style.fontWeight = node.style.fontWeight as React.CSSProperties['fontWeight'];
  if (node.style.fontStyle) style.fontStyle = node.style.fontStyle;
  if (node.style.textDecoration) style.textDecoration = node.style.textDecoration;
  if (node.style.textAlign) style.textAlign = node.style.textAlign;

  const hasStyle = Object.keys(style).length > 0;
  const children = node.children.map((child, idx) => renderNode(child, `${key}-${idx}`));

  return React.createElement(
    node.tag,
    hasStyle ? { key, style } : { key },
    children.length > 0 ? children : null,
  );
}

/**
 * Safely renders Admin-styled footer HTML (partial-word colors, font sizes,
 * highlights, bold/italic/underline, alignment) as pure React elements.
 * Never uses dangerouslySetInnerHTML.
 */
export const SafeStyledHtml: React.FC<SafeStyledHtmlProps> = ({
  html,
  fallback = '',
  className,
  as = 'span',
}) => {
  const source = html && html.trim() ? html : fallback;
  const nodes = useMemo(() => parseSanitizedHtmlToNodes(source), [source]);

  const rendered = useMemo(
    () => nodes.map((node, idx) => renderNode(node, `rn-${idx}`)),
    [nodes],
  );

  // If the styled HTML contains a block alignment, ensure wrapper displays cleanly across full width
  const hasAlign = useMemo(
    () => nodes.some((n) => n.type === 'element' && Boolean(n.style.textAlign)),
    [nodes],
  );

  const Wrapper = hasAlign && as === 'span' ? 'div' : as;
  const finalClass = hasAlign && as === 'span' ? `w-full ${className || ''}`.trim() : className;

  return React.createElement(Wrapper, finalClass ? { className: finalClass } : undefined, rendered);
};
