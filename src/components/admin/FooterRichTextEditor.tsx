import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Highlighter,
  Italic,
  Minus,
  Palette,
  Plus,
  Underline,
} from 'lucide-react';
import { sanitizeFooterRichHtml, stripHtmlToPlainText } from '../../lib/richTextHtml';

interface FooterRichTextEditorProps {
  label: string;
  helperText?: string;
  value: string;
  onChange: (nextHtml: string) => void;
  defaultFontSize?: number;
  multiline?: boolean;
  darkPreview?: boolean;
  placeholder?: string;
}

const QUICK_COLORS = [
  '#ffffff',
  '#ef4444',
  '#3b82f6',
  '#facc15',
  '#22c55e',
  '#fb923c',
  '#ec4899',
  '#cbd5e1',
];

const QUICK_BG_COLORS = [
  '#fef08a',
  '#dc2626',
  '#0B5ED7',
  '#059669',
  '#7c3aed',
  '#0f172a',
];

function stripPropFromFragment(fragment: DocumentFragment, cssProp: string) {
  const els = fragment.querySelectorAll<HTMLElement>('[style]');
  els.forEach((el) => {
    el.style.removeProperty(cssProp);
    if (!el.getAttribute('style')?.trim()) {
      el.removeAttribute('style');
    }
  });
  if (cssProp === 'color') {
    fragment.querySelectorAll('font[color]').forEach((el) => el.removeAttribute('color'));
  }
}

function getAlignmentFromHtml(html: string): 'left' | 'center' | 'right' {
  const m = /text-align\s*:\s*(left|center|right)/i.exec(html);
  if (m) return m[1].toLowerCase() as 'left' | 'center' | 'right';
  return 'left';
}

export const FooterRichTextEditor: React.FC<FooterRichTextEditorProps> = ({
  label,
  helperText,
  value,
  onChange,
  defaultFontSize = 14,
  multiline = false,
  darkPreview = true,
  placeholder = 'Type text, highlight any word or part of a word, then pick style...',
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string>('');
  const [textColor, setTextColor] = useState('#ef4444');
  const [bgColor, setBgColor] = useState('#fef08a');
  const [fontSize, setFontSize] = useState<number>(defaultFontSize);
  const [alignment, setAlignment] = useState<'left' | 'center' | 'right'>(() =>
    getAlignmentFromHtml(value),
  );
  const [hasSelection, setHasSelection] = useState(false);

  // Sync external value changes (e.g., reset defaults or Firestore snapshot) into the editor
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeFooterRichHtml(value);
    if (safe !== lastEmittedRef.current) {
      editor.innerHTML = safe;
      lastEmittedRef.current = safe;
      setAlignment(getAlignmentFromHtml(safe));
    }
  }, [value]);

  const emitChange = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const clean = sanitizeFooterRichHtml(editor.innerHTML);
    lastEmittedRef.current = clean;
    onChange(clean);
  }, [onChange]);

  const saveSelection = useCallback(() => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;
    savedRangeRef.current = range.cloneRange();
    setHasSelection(!range.collapsed);
  }, []);

  const restoreSelection = useCallback((): Range | null => {
    const editor = editorRef.current;
    if (!editor) return null;
    const sel = window.getSelection();
    if (!sel) return null;
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
      return savedRangeRef.current;
    }
    if (sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      return sel.getRangeAt(0);
    }
    return null;
  }, []);

  const applyInlineStyle = useCallback(
    (cssProp: 'color' | 'background-color' | 'font-size', cssValue: string) => {
      const editor = editorRef.current;
      if (!editor) return;

      const sel = window.getSelection();
      const range = restoreSelection();

      // If no specific range is selected, apply style across all text inside this field
      if (!range || range.collapsed) {
        const plain = editor.innerHTML;
        if (!plain.trim()) return;
        const fullRange = document.createRange();
        fullRange.selectNodeContents(editor);
        const contents = fullRange.extractContents();
        stripPropFromFragment(contents, cssProp);
        if (cssValue) {
          const span = document.createElement('span');
          span.style.setProperty(cssProp, cssValue);
          span.appendChild(contents);
          fullRange.insertNode(span);
        } else {
          fullRange.insertNode(contents);
        }
        emitChange();
        return;
      }

      const extracted = range.extractContents();
      stripPropFromFragment(extracted, cssProp);

      const wrapper = document.createElement('span');
      if (cssValue) {
        wrapper.style.setProperty(cssProp, cssValue);
      }
      wrapper.appendChild(extracted);
      range.insertNode(wrapper);

      // Re-select the newly styled span so Admin can immediately apply another style (e.g., color + font size)
      if (sel) {
        const newRange = document.createRange();
        newRange.selectNodeContents(wrapper);
        sel.removeAllRanges();
        sel.addRange(newRange);
        savedRangeRef.current = newRange.cloneRange();
        setHasSelection(true);
      }

      emitChange();
    },
    [emitChange, restoreSelection],
  );

  const applyFormatCommand = useCallback(
    (command: 'bold' | 'italic' | 'underline') => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus();
      const range = restoreSelection();
      if (!range || range.collapsed) {
        const fullRange = document.createRange();
        fullRange.selectNodeContents(editor);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(fullRange);
        }
      }
      try {
        document.execCommand(command, false);
      } catch {
        // ignore unsupported browser command
      }
      saveSelection();
      emitChange();
    },
    [emitChange, restoreSelection, saveSelection],
  );

  const applyAlignment = useCallback(
    (nextAlign: 'left' | 'center' | 'right') => {
      const editor = editorRef.current;
      if (!editor) return;
      setAlignment(nextAlign);

      // Wrap or update top-level alignment div cleanly without nesting
      const onlyChild =
        editor.children.length === 1 &&
        editor.firstElementChild?.tagName.toLowerCase() === 'div' &&
        editor.childNodes.length === 1
          ? (editor.firstElementChild as HTMLDivElement)
          : null;

      if (nextAlign === 'left') {
        if (onlyChild) {
          onlyChild.style.removeProperty('text-align');
          if (!onlyChild.getAttribute('style')?.trim()) {
            editor.innerHTML = onlyChild.innerHTML;
          }
        }
      } else if (onlyChild) {
        onlyChild.style.textAlign = nextAlign;
      } else {
        const div = document.createElement('div');
        div.style.textAlign = nextAlign;
        while (editor.firstChild) {
          div.appendChild(editor.firstChild);
        }
        editor.appendChild(div);
      }

      emitChange();
    },
    [emitChange],
  );

  const handleFontSizeChange = useCallback(
    (nextPx: number) => {
      const clamped = Math.min(32, Math.max(12, Math.round(nextPx)));
      setFontSize(clamped);
      applyInlineStyle('font-size', `${clamped}px`);
    },
    [applyInlineStyle],
  );

  const handleClearFormatting = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const plain = stripHtmlToPlainText(editor.innerHTML);
    editor.textContent = plain;
    setAlignment('left');
    savedRangeRef.current = null;
    setHasSelection(false);
    emitChange();
  }, [emitChange]);

  const keepFocus = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Field Header */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-900">{label}</div>
          {helperText && <div className="text-[11px] text-slate-500">{helperText}</div>}
        </div>
        <span
          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
            hasSelection
              ? 'bg-blue-50 text-[#0B5ED7] border-blue-200'
              : 'bg-slate-100 text-slate-500 border-slate-200'
          }`}
        >
          {hasSelection ? 'Selection active — styles apply to highlighted text' : 'Highlight any word or letter to style it'}
        </span>
      </div>

      {/* Rich Text Toolbar */}
      <div className="px-3 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
        {/* Bold / Italic / Underline */}
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => applyFormatCommand('bold')}
            title="Bold"
            aria-label={`Bold ${label}`}
            className="w-8 h-7 flex items-center justify-center text-slate-700 hover:bg-blue-50 hover:text-[#0B5ED7] cursor-pointer border-r border-slate-200"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => applyFormatCommand('italic')}
            title="Italic"
            aria-label={`Italic ${label}`}
            className="w-8 h-7 flex items-center justify-center text-slate-700 hover:bg-blue-50 hover:text-[#0B5ED7] cursor-pointer border-r border-slate-200"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => applyFormatCommand('underline')}
            title="Underline"
            aria-label={`Underline ${label}`}
            className="w-8 h-7 flex items-center justify-center text-slate-700 hover:bg-blue-50 hover:text-[#0B5ED7] cursor-pointer"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Text Alignment */}
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
          {(
            [
              { id: 'left', icon: AlignLeft, title: 'Align Left' },
              { id: 'center', icon: AlignCenter, title: 'Align Center' },
              { id: 'right', icon: AlignRight, title: 'Align Right' },
            ] as const
          ).map((item, idx) => {
            const Icon = item.icon;
            const active = alignment === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => applyAlignment(item.id)}
                title={item.title}
                aria-label={`${item.title} ${label}`}
                className={`w-8 h-7 flex items-center justify-center cursor-pointer transition-colors ${
                  idx < 2 ? 'border-r border-slate-200' : ''
                } ${
                  active
                    ? 'bg-[#0B5ED7] text-white'
                    : 'text-slate-700 hover:bg-blue-50 hover:text-[#0B5ED7]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>

        {/* Text Color Picker + Quick Swatches */}
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 h-7">
          <Palette className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="color"
            value={textColor}
            onMouseDown={saveSelection}
            onChange={(e) => {
              const next = e.target.value;
              setTextColor(next);
              applyInlineStyle('color', next);
            }}
            aria-label={`Text color picker for ${label}`}
            title="Pick any text color"
            className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer shrink-0"
          />
          <div className="flex items-center gap-1">
            {QUICK_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  setTextColor(swatch);
                  applyInlineStyle('color', swatch);
                }}
                title={`Set text color ${swatch}`}
                aria-label={`Set text color ${swatch}`}
                className="w-4 h-4 rounded-full border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>

        {/* Background Highlight Color Picker (optional) */}
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 h-7">
          <Highlighter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="color"
            value={bgColor}
            onMouseDown={saveSelection}
            onChange={(e) => {
              const next = e.target.value;
              setBgColor(next);
              applyInlineStyle('background-color', next);
            }}
            aria-label={`Background highlight picker for ${label}`}
            title="Pick text background highlight color"
            className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer shrink-0"
          />
          <div className="hidden sm:flex items-center gap-1">
            {QUICK_BG_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  setBgColor(swatch);
                  applyInlineStyle('background-color', swatch);
                }}
                title={`Highlight background ${swatch}`}
                aria-label={`Highlight background ${swatch}`}
                className="w-4 h-4 rounded border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => applyInlineStyle('background-color', '')}
            title="Remove background highlight"
            className="text-[10px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer pl-1 border-l border-slate-200"
          >
            None
          </button>
        </div>

        {/* Font Size Slider + Minus / Plus (12px - 32px) */}
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 h-7">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => handleFontSizeChange(fontSize - 1)}
            title="Decrease font size"
            aria-label={`Decrease font size for ${label}`}
            className="w-5 h-5 rounded hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="range"
            min={12}
            max={32}
            step={1}
            value={fontSize}
            onMouseDown={saveSelection}
            onChange={(e) => handleFontSizeChange(Number(e.target.value))}
            aria-label={`Font size slider for ${label}`}
            className="w-20 accent-[#0B5ED7] cursor-pointer"
          />
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => handleFontSizeChange(fontSize + 1)}
            title="Increase font size"
            aria-label={`Increase font size for ${label}`}
            className="w-5 h-5 rounded hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
          <span className="text-[11px] font-bold text-slate-700 tabular-nums w-8 text-right">
            {fontSize}px
          </span>
        </div>

        {/* Clear Formatting */}
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={handleClearFormatting}
          title="Clear all styles from this field"
          className="h-7 px-2 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ml-auto"
        >
          <Eraser className="w-3 h-3" /> Clear
        </button>
      </div>

      {/* Editable WYSIWYG Canvas (matches dark navy footer surface so colors look true-to-life) */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`${label} rich text editor`}
        aria-multiline={multiline}
        data-placeholder={placeholder}
        onInput={emitChange}
        onMouseUp={saveSelection}
        onKeyUp={saveSelection}
        onBlur={() => {
          saveSelection();
          emitChange();
        }}
        className={`w-full px-4 py-3 outline-none focus:ring-2 focus:ring-inset focus:ring-blue-400/60 leading-relaxed break-words ${
          multiline ? 'min-h-[76px]' : 'min-h-[46px]'
        } ${
          darkPreview
            ? 'bg-[#0B1F3A] text-slate-100'
            : 'bg-white text-slate-900'
        }`}
        style={{ fontSize: `${defaultFontSize}px` }}
      />
    </div>
  );
};
