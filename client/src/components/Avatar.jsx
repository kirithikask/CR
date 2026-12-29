const PALETTE = ['#1b4fd8', '#147a5b', '#b7791f', '#8a3ffc', '#c2410c', '#0e7490', '#9d174d'];

export function initials(name = '?') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function colorFor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

const SIZES = {
  sm: 'h-6 w-6 text-[10px]',
  md: 'h-8 w-8 text-[11px]',
  lg: 'h-9 w-9 text-xs',
};

export default function Avatar({ name, size = 'md', className = '', title }) {
  const label = name || 'Unknown';
  return (
    <span
      title={title || label}
      aria-label={label}
      className={`inline-grid shrink-0 place-items-center rounded-full font-mono font-semibold text-white ring-2 ring-surface ${SIZES[size] || SIZES.md} ${className}`}
      style={{ backgroundColor: colorFor(label) }}
    >
      {initials(label)}
    </span>
  );
}
