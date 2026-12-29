import { useEffect, useRef, useState } from 'react';
import MarkdownPreview from './MarkdownPreview.jsx';

function slugify(text) {
  return (
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'architecture-decision-record'
  );
}

export default function AdrView({ adr, loading, error, onGenerate, canGenerate }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function copyMarkdown() {
    setCopyError('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(adr);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = adr;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
      }
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError('Could not copy automatically — select the markdown text and copy it manually.');
    }
  }

  function downloadMarkdown() {
    const title = adr.match(/^#\s+ADR:\s*(.+)$/m)?.[1] || 'ADR';
    const blob = new Blob([adr], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugify(title)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const hasAdr = Boolean(adr && adr.trim());

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold tracking-tight">
            Architecture Decision Record
          </h3>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            Synthesized from resolved review threads.
          </p>
        </div>
        {hasAdr && (
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            <button
              type="button"
              onClick={copyMarkdown}
              className="rounded-[5px] border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-ink"
            >
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={downloadMarkdown}
              className="rounded-[5px] border border-ink bg-ink px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-ink/85"
            >
              Download .md
            </button>
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-[6px] border border-vermilion/35 bg-vermilion/[0.07] px-3 py-2 text-sm leading-5 text-vermilion"
        >
          {error}
        </p>
      )}
      {copyError && <p className="mt-2 text-xs text-vermilion">{copyError}</p>}

      {loading && (
        <div className="mt-4 rounded-[8px] border border-line bg-white p-4">
          <div className="h-5 w-2/3 animate-pulse rounded bg-line" />
          <div className="mt-3 h-3 w-full animate-pulse rounded bg-line/70" />
          <div className="mt-2.5 h-3 w-5/6 animate-pulse rounded bg-line/70" />
          <p className="mt-3 font-mono text-[11px] text-muted">Drafting ADR from resolved threads…</p>
        </div>
      )}

      {!loading && !hasAdr && (
        <div className="mt-4 rounded-[8px] border border-dashed border-line bg-white p-5 text-center">
          <p className="font-display text-lg font-medium">No ADR generated yet</p>
          <p className="mx-auto mt-1 max-w-[260px] text-sm leading-5 text-muted">
            Resolve review threads, then generate a decision record with context, decision and
            consequences.
          </p>
          <button
            type="button"
            onClick={onGenerate}
            disabled={!canGenerate}
            title={canGenerate ? 'Generate ADR' : 'Viewers cannot generate ADRs'}
            className="mt-4 rounded-[6px] bg-cobalt px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-cobalt-dark disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
          >
            Generate ADR
          </button>
        </div>
      )}

      {hasAdr && !loading && (
        <div className="mt-4 rounded-[8px] border border-line bg-white p-4 shadow-[2px_2px_0_rgba(16,26,40,0.06)]">
          <MarkdownPreview markdown={adr} />
        </div>
      )}
    </div>
  );
}
