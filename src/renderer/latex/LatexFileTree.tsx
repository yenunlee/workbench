import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type MouseEvent as ReactMouseEvent, useEffect, useRef, useState } from 'react';
import type { LatexFileNode } from '../../shared/latex-types';
import { useLatexWorkspace } from './LatexWorkspaceContext';

function FileIcon({ name }: { name: string }) {
  if (name.endsWith('.tex') || name.endsWith('.sty') || name.endsWith('.cls')) return <FileCode2 size={14} />;
  return <FileText size={14} />;
}

type ContextMenuState = { x: number; y: number; node: LatexFileNode | null };
type EntryDialogState = {
  mode: 'rename' | 'file' | 'directory';
  node?: LatexFileNode;
  parentPath: string;
  value: string;
};

function parentPath(relativePath: string) {
  const separator = relativePath.lastIndexOf('/');
  return separator < 0 ? '' : relativePath.slice(0, separator);
}

function TreeNode({
  node,
  depth,
  onContextMenu,
}: {
  node: LatexFileNode;
  depth: number;
  onContextMenu: (event: ReactMouseEvent, node: LatexFileNode) => void;
}) {
  const { activeFile, openFile } = useLatexWorkspace();
  const [expanded, setExpanded] = useState(true);

  if (node.type === 'directory') {
    return (
      <div className="latex-tree-group">
        <button
          className="latex-tree-row"
          style={{ paddingLeft: 8 + depth * 14 }}
          type="button"
          onClick={() => setExpanded((value) => !value)}
          onContextMenu={(event) => onContextMenu(event, node)}
        >
          {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {expanded ? <FolderOpen size={14} /> : <Folder size={14} />}
          <span>{node.name}</span>
        </button>
        {expanded && node.children?.map((child) => <TreeNode key={child.path} node={child} depth={depth + 1} onContextMenu={onContextMenu} />)}
      </div>
    );
  }

  return (
    <button
      className={`latex-tree-row latex-tree-file ${activeFile === node.path ? 'latex-tree-row--active' : ''}`}
      style={{ paddingLeft: 24 + depth * 14 }}
      type="button"
      onClick={() => void (node.editable === false ? window.workbench.latex.openEntry(node.path) : openFile(node.path))}
      onContextMenu={(event) => onContextMenu(event, node)}
      title={node.path}
    >
      <FileIcon name={node.name} />
      <span>{node.name}</span>
    </button>
  );
}

export function LatexFileTree() {
  const { createEntry, deleteEntry, project, renameEntry, uploadEntries } = useLatexWorkspace();
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [dialog, setDialog] = useState<EntryDialogState | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', escape); };
  }, [menu]);

  if (!project) return <div className="latex-tree-loading">Loading project…</div>;

  const openMenu = (event: ReactMouseEvent, node: LatexFileNode | null) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: Math.min(event.clientX, window.innerWidth - 190), y: Math.min(event.clientY, window.innerHeight - 250), node });
  };
  const destination = menu?.node?.type === 'directory' ? menu.node.path : parentPath(menu?.node?.path ?? '');
  const protectedEntry = Boolean(menu?.node && (menu.node.path === project.entryFile || project.entryFile.startsWith(`${menu.node.path}/`)));

  const openEntryDialog = (mode: EntryDialogState['mode']) => {
    setDialogError(null);
    setDialog({
      mode,
      node: mode === 'rename' ? menu?.node ?? undefined : undefined,
      parentPath: destination,
      value: mode === 'rename' ? menu?.node?.name ?? '' : mode === 'file' ? 'untitled.tex' : 'new-folder',
    });
    setMenu(null);
  };

  const submitDialog = async () => {
    if (!dialog?.value.trim() || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      if (dialog.mode === 'rename' && dialog.node) await renameEntry(dialog.node.path, dialog.value);
      else await createEntry(dialog.mode === 'file' ? 'file' : 'directory', dialog.parentPath, dialog.value);
      setDialog(null);
    } catch (reason) {
      setDialogError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const removeEntry = async () => {
    const node = menu?.node;
    setMenu(null);
    if (!node || protectedEntry || !window.confirm(`Delete “${node.name}”? This cannot be undone.`)) return;
    try {
      await deleteEntry(node.path);
    } catch (reason) {
      window.alert(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <>
      <div className="latex-file-tree" onContextMenu={(event) => openMenu(event, null)}>
        {project.files.map((node) => <TreeNode key={node.path} node={node} depth={0} onContextMenu={openMenu} />)}
      </div>

      {menu && (
        <div className="latex-tree-context-menu" ref={menuRef} style={{ left: menu.x, top: menu.y }} role="menu">
          <span className="latex-context-location">{menu.node ? menu.node.name : project.name}</span>
          <button type="button" role="menuitem" onClick={() => openEntryDialog('file')}><FilePlus2 size={14} />New file</button>
          <button type="button" role="menuitem" onClick={() => openEntryDialog('directory')}><FolderPlus size={14} />New folder</button>
          <button type="button" role="menuitem" onClick={() => {
            setMenu(null);
            void uploadEntries(destination).catch((reason) => window.alert(reason instanceof Error ? reason.message : String(reason)));
          }}><Upload size={14} />Upload files…</button>
          {menu.node && <span className="latex-context-separator" />}
          {menu.node && <button type="button" role="menuitem" disabled={protectedEntry} title={protectedEntry ? 'Edit the main document title from the clearly labelled field above the editor.' : undefined} onClick={() => openEntryDialog('rename')}><Pencil size={14} />Rename…</button>}
          {menu.node && <button className="is-danger" type="button" role="menuitem" disabled={protectedEntry} onClick={() => void removeEntry()}><Trash2 size={14} />Delete</button>}
        </div>
      )}

      {dialog && (
        <div className="dialog-backdrop latex-entry-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDialog(null); }}>
          <form className="latex-entry-dialog" onSubmit={(event) => { event.preventDefault(); void submitDialog(); }}>
            <header><div><span>{dialog.mode === 'rename' ? 'RENAME' : dialog.mode === 'file' ? 'NEW FILE' : 'NEW FOLDER'}</span><h2>{dialog.mode === 'rename' ? `Rename ${dialog.node?.name}` : dialog.mode === 'file' ? 'Create a LaTeX file' : 'Create a folder'}</h2></div><button type="button" aria-label="Close" disabled={busy} onClick={() => setDialog(null)}><X size={15} /></button></header>
            <label><span>Name</span><input autoFocus value={dialog.value} onChange={(event) => setDialog({ ...dialog, value: event.target.value })} maxLength={120} /></label>
            {dialogError && <div className="new-project-error">{dialogError}</div>}
            <footer><button className="secondary-action" type="button" disabled={busy} onClick={() => setDialog(null)}>Cancel</button><button className="primary-action" type="submit" disabled={busy || !dialog.value.trim()}>{busy ? 'Saving…' : dialog.mode === 'rename' ? 'Rename' : 'Create'}</button></footer>
          </form>
        </div>
      )}
    </>
  );
}
