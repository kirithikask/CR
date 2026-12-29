import { useState } from 'react';

const SEVERITY_STYLES = {
  HIGH: 'border-vermilion/40 bg-vermilion/10 text-vermilion',
  MEDIUM: 'border-amber/40 bg-amber/10 text-amber',
  LOW: 'border-line bg-paper text-muted',
};

function lineLabel(risk) {
  return risk.startLine === risk.endLine
    ? `L${risk.startLine}`
    : `L${risk.startLine}–L${risk.endLine}`;
}

function sourceLabel(result) {
  if (result.cacheHit) return 'Cache Hit';
  if (result.source === 'llm') return 'LLM Verified';
  if (result.source === 'heuristic') return 'Static Fallback';
  return 'No changes';
}

export default function AiPanel({
  result,
  loading,
  error,
  onRun,
  onConvert,
  canConvert,
  budget,
  disabledReason = '',
}) {
  const [convertingKey, setConvertingKey] = useState(null);
  const [convertError, setConvertError] = useState('');

  async function convert(risk, key) {
    setConvertingKey(key);
    setConvertError('');
    try {
      await onConvert(risk);
    } catch (err) {
      setConvertError(err.message);
    } finally {
      setConvertingKey(null);
    }
  }

  const used = result?.tokensUsedToday ?? budget?.used;
  const limit = result?.dailyTokenLimit ?? budget?.limit;
  const runDisabled = loading || Boolean(disabledReason);

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold tracking-tight">AI diff audit</h3>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            Checks changed lines for N+1 queries, auth gaps, races and error handling.
          </p>
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={runDisabled}
          title={disabledReason || 'Run the AI audit against the saved diff'}
          className="shrink-0 rounded-[6px] bg-pine px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#10624a] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Auditing…' : 'Run AI review'}
        </button>
      </div>
      {disabledReason && !loading && (
        <p className="mt-2 rounded-[6px] border border-line bg-white px-3 py-2 text-xs leading-5 text-muted">
          {disabledReason}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-[6px] border border-vermilion/35 bg-vermilion/[0.07] px-3 py-2 text-sm leading-5 text-vermilion"
        >
          {error}
        </p>
      )}

      {loading && (
        <div className="mt-4 rounded-[8px] border border-line bg-white p-4">
          <div className="h-3 w-1/2 animate-pulse rounded bg-line" />
          <div className="mt-2.5 h-3 w-full animate-pulse rounded bg-line/70" />
          <div className="mt-2.5 h-3 w-4/5 animate-pulse rounded bg-line/70" />
          <p className="mt-3 font-mono text-[11px] text-muted">Reviewing changed lines…</p>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="mt-4 rounded-[8px] border border-dashed border-line bg-white p-5 text-center">
          <p className="font-display text-lg font-medium">No audit yet</p>
          <p className="mx-auto mt-1 max-w-[250px] text-sm leading-5 text-muted">
            Run an audit against the saved diff. A cache hit reuses the same diff at 0 tokens, and a
            static fallback scans locally when the LLM is unavailable.
          </p>
          {typeof used === 'number' && typeof limit === 'number' && (
            <p className="mt-3 font-mono text-[11px] text-muted">
              {used.toLocaleString()} / {limit.toLocaleString()} tokens used today
            </p>
          )}
        </div>
      )}

      {result && !loading && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-[5px] border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                result.cacheHit
                  ? 'border-cobalt/35 bg-cobalt/10 text-cobalt'
                  : result.source === 'heuristic'
                    ? 'border-amber/40 bg-amber/10 text-amber'
                    : 'border-pine/35 bg-pine/10 text-pine'
              }`}
            >
              {sourceLabel(result)}
            </span>
            <span className="rounded-[5px] border border-line bg-white px-2 py-0.5 font-mono text-[10px] text-muted">
              {result.cacheHit
                ? 'Cache Hit · 0 tokens'
                : result.source === 'heuristic'
                  ? `Static Fallback · ${(result.tokensConsumed ?? 0).toLocaleString()} tokens consumed`
                  : `LLM Verified · ${(result.tokensConsumed ?? 0).toLocaleString()} tokens consumed`}
            </span>
            {typeof used === 'number' && typeof limit === 'number' && (
              <span
                className="rounded-[5px] border border-line bg-white px-2 py-0.5 font-mono text-[10px] text-muted"
                title="Workspace daily AI token budget"
              >
                {used.toLocaleString()} / {limit.toLocaleString()} today
              </span>
            )}
          </div>

          <p className="mt-3 border-l-2 border-cobalt/35 pl-3 text-sm leading-5 text-ink/90">
            {result.summary}
          </p>

          <div className="mt-4 flex items-baseline justify-between">
            <h4 className="text-sm font-semibold">Line-anchored risks</h4>
            <span className="font-mono text-[11px] text-muted">
              {(result.risks || []).length} flagged
            </span>
          </div>

          {convertError && (
            <p role="alert" className="mt-2 text-xs text-vermilion">
              {convertError}
            </p>
          )}

          {result.risks?.length ? (
            <ul className="mt-2.5 space-y-2.5">
              {result.risks.map((risk, idx) => {
                const key = `${risk.startLine}-${risk.endLine}-${risk.category}-${idx}`;
                const converting = convertingKey === key;
                return (
                  <li key={key} className="rounded-[8px] border border-line bg-white p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-[5px] border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cobalt">
                        {lineLabel(risk)}
                      </span>
                      <span className="rounded-[5px] border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink">
                        {risk.category}
                      </span>
                      <span
                        className={`ml-auto rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          SEVERITY_STYLES[risk.severity] || SEVERITY_STYLES.MEDIUM
                        }`}
                      >
                        {risk.severity}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-5">{risk.title}</p>
                    <p className="mt-1 text-sm leading-5 text-muted">{risk.suggestion}</p>
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        disabled={!canConvert || convertingKey !== null}
                        title={
                          canConvert ? 'Convert this risk into a review thread' : 'Viewers cannot create threads'
                        }
                        onClick={() => convert(risk, key)}
                        className="rounded-[5px] border border-ink bg-white px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:border-line disabled:bg-paper disabled:text-muted"
                      >
                        {converting ? 'Converting…' : 'Convert to Thread'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2.5 rounded-[8px] border border-dashed border-line bg-white p-4 text-center text-sm text-muted">
              No risks flagged on changed lines.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
