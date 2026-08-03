export function TexMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`tex-wordmark ${compact ? 'tex-wordmark--compact' : ''}`} aria-hidden="true">
      <span>T</span><span className="tex-wordmark-e">E</span><span>X</span>
    </span>
  );
}
