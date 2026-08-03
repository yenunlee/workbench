type CodexSidebarToggleIconProps = {
  sidebarOpen: boolean;
  size?: number;
};

// Exact PanelLeftOpen / PanelLeftClose geometry used by the installed Codex app.
export function CodexSidebarToggleIcon({ sidebarOpen, size = 16 }: CodexSidebarToggleIconProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      {sidebarOpen ? <path d="m16 15-3-3 3-3" /> : <path d="m14 9 3 3-3 3" />}
    </svg>
  );
}
