'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { useEffect, useCallback } from 'react';

const BORDER = '#E0DDD7';
const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const ACCENT = 'var(--color-brand)';
const SURF = '#F7F6F3';
const BTN_BG = '#ECEAE4';

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}

function ToolbarButton({ onClick, active, disabled, title, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 30,
        height: 30,
        borderRadius: 5,
        border: 'none',
        cursor: disabled ? 'default' : 'pointer',
        background: active ? ACCENT : 'transparent',
        color: active ? '#fff' : disabled ? '#C8C4BE' : MED,
        fontSize: 13,
        fontWeight: 600,
        fontFamily: 'inherit',
        transition: 'background 0.1s, color 0.1s',
      }}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div style={{ width: 1, height: 20, background: BORDER, margin: '0 4px' }} />;
}

interface RichEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: number;
}

export default function RichEditor({
  value,
  onChange,
  placeholder = 'Write your post…',
  minHeight = 400,
}: RichEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({ openOnClick: false, autolink: true }),
      Image.configure({ inline: false }),
      Placeholder.configure({ placeholder }),
      CharacterCount,
    ],
    content: value,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        style: `min-height: ${minHeight}px; outline: none; padding: 20px 24px; font-size: 16px; line-height: 1.75; color: ${INK}; font-family: 'Inter', system-ui, sans-serif;`,
      },
    },
  });

  // Sync external value changes (e.g., when loading a saved post)
  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (current !== value && value !== undefined) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  const addImage = useCallback(() => {
    const url = window.prompt('Image URL:');
    if (url && editor) editor.chain().focus().setImage({ src: url }).run();
  }, [editor]);

  const setLink = useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('URL:', prev ?? '');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().setLink({ href: url }).run();
  }, [editor]);

  if (!editor) return null;

  const wordCount = editor.storage.characterCount?.words?.() ?? 0;

  return (
    <div
      style={{
        border: `1px solid ${BORDER}`,
        borderRadius: 8,
        background: '#fff',
        overflow: 'hidden',
      }}
    >
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 2,
          padding: '8px 12px',
          borderBottom: `1px solid ${BORDER}`,
          background: SURF,
        }}
      >
        {/* Headings */}
        <ToolbarButton
          title="Heading 1"
          active={editor.isActive('heading', { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          H1
        </ToolbarButton>
        <ToolbarButton
          title="Heading 2"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </ToolbarButton>
        <ToolbarButton
          title="Heading 3"
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H3
        </ToolbarButton>
        <Divider />
        {/* Inline */}
        <ToolbarButton
          title="Bold (Ctrl+B)"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <b>B</b>
        </ToolbarButton>
        <ToolbarButton
          title="Italic (Ctrl+I)"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <i>I</i>
        </ToolbarButton>
        <ToolbarButton
          title="Strikethrough"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <s>S</s>
        </ToolbarButton>
        <ToolbarButton
          title="Code"
          active={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          {'<>'}
        </ToolbarButton>
        <Divider />
        {/* Lists */}
        <ToolbarButton
          title="Bullet list"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          ≡
        </ToolbarButton>
        <ToolbarButton
          title="Numbered list"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          1.
        </ToolbarButton>
        <Divider />
        {/* Blocks */}
        <ToolbarButton
          title="Blockquote"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          "
        </ToolbarButton>
        <ToolbarButton
          title="Code block"
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          {'{ }'}
        </ToolbarButton>
        <ToolbarButton title="Horizontal rule" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
          —
        </ToolbarButton>
        <Divider />
        {/* Media */}
        <ToolbarButton title="Link" active={editor.isActive('link')} onClick={setLink}>
          🔗
        </ToolbarButton>
        <ToolbarButton title="Image" onClick={addImage}>
          🖼
        </ToolbarButton>
        <Divider />
        {/* History */}
        <ToolbarButton
          title="Undo (Ctrl+Z)"
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          ↩
        </ToolbarButton>
        <ToolbarButton
          title="Redo (Ctrl+Y)"
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          ↪
        </ToolbarButton>
      </div>

      {/* Editor area */}
      <div style={{ position: 'relative' }}>
        <EditorContent editor={editor} />
      </div>

      {/* Footer */}
      <div
        style={{
          borderTop: `1px solid ${BORDER}`,
          padding: '8px 16px',
          display: 'flex',
          justifyContent: 'flex-end',
          background: SURF,
        }}
      >
        <span style={{ fontSize: 12, color: SUB, fontFamily: 'Inter, system-ui, sans-serif' }}>
          {wordCount} {wordCount === 1 ? 'word' : 'words'}
        </span>
      </div>

      <style>{`
        .ProseMirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          color: ${SUB};
          pointer-events: none;
          float: left;
          height: 0;
        }
        .ProseMirror h1 { font-family: var(--font-sora), system-ui, sans-serif; font-size: 32px; font-weight: 700; line-height: 1.2; margin: 1.5em 0 0.5em; letter-spacing: -0.02em; color: ${INK}; }
        .ProseMirror h2 { font-family: var(--font-sora), system-ui, sans-serif; font-size: 24px; font-weight: 700; line-height: 1.25; margin: 1.5em 0 0.5em; color: ${INK}; }
        .ProseMirror h3 { font-family: var(--font-sora), system-ui, sans-serif; font-size: 20px; font-weight: 700; margin: 1.5em 0 0.5em; color: ${INK}; }
        .ProseMirror p { margin: 0 0 1em; }
        .ProseMirror a { color: ${ACCENT}; text-decoration: underline; }
        .ProseMirror blockquote { border-left: 3px solid ${ACCENT}; margin: 0 0 1em; padding: 2px 0 2px 16px; color: ${SUB}; font-style: italic; }
        .ProseMirror code { font-family: 'SF Mono', monospace; font-size: 0.875em; background: #F0EEE9; border: 1px solid ${BORDER}; border-radius: 4px; padding: 1px 5px; }
        .ProseMirror pre { background: #0D1126; border-radius: 8px; padding: 16px 20px; overflow-x: auto; margin: 0 0 1em; }
        .ProseMirror pre code { background: none; border: none; padding: 0; color: #E8E5DF; font-size: 14px; }
        .ProseMirror ul, .ProseMirror ol { padding-left: 1.5em; margin: 0 0 1em; }
        .ProseMirror li { margin-bottom: 0.3em; }
        .ProseMirror hr { border: none; border-top: 1px solid ${BORDER}; margin: 2em 0; }
        .ProseMirror img { max-width: 100%; border-radius: 8px; border: 1px solid ${BORDER}; }
        .ProseMirror strong { font-weight: 600; }
      `}</style>
    </div>
  );
}

export { ACCENT as _ACCENT, BTN_BG as _BTN_BG };
