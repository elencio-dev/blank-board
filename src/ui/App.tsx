import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadWorkspaceData, saveWorkspaceData } from '../core/persist';
import { Gestures } from '../core/gestures';
import { ImportSession } from '../core/importSession';
import { ReferenceStore, createMemoryStorage } from '../core/reference';
import { needsMath } from '../core/needsMath';
import { parseScene, serializeScene } from '../core/serialize';
import { createEditorStore, type EditorStore } from '../core/store';
import { WorkspaceStore } from '../core/workspaces';
import { download, sceneToSvg, svgToPngBlob } from '../render/exportScene';
import { loadMathJax, measureFormula } from '../render/formula';
import { measureText } from '../render/text';
import { Canvas } from './Canvas';
import { FormulaDialog } from './FormulaDialog';
import { Icon } from './icons';
import { ImportPanel } from './ImportPanel';
import { ReferenceLayer, SuggestionGhosts } from './ImportOverlay';
import { createImportFlow } from './importFlow';
import { realImageTools, type ImageTools } from './imageTools';
import { LinksDrawer } from './LinksDrawer';
import { realPictureTools, type PictureTools } from './picture';
import { screenToScene } from '../core/camera';
import { createIndexedDbStorage } from './referenceDb';
import { IMAGE_IMPORT_ENABLED } from './features';
import { useImageDrop } from './useImageDrop';
import { useImportState } from './useImport';
import { LinksPage } from './LinksPage';
import { PropertiesPanel } from './PropertiesPanel';
import { handleShortcut } from './shortcuts';
import { ALL_TOOLS, Toolbar } from './Toolbar';
import { useDialog } from './useDialog';
import { useMenu } from './keyboardNav';
import { useEditorState } from './useEditor';
import { useWorkspaceState } from './useWorkspaces';
import { WorkspaceBar } from './WorkspaceBar';

export function createAppStore(): EditorStore {
  const saved = loadWorkspaceData();
  const open = saved?.workspaces.find((w) => w.id === saved.activeId);
  return createEditorStore({ measureText, measureFormula }, saved && open ? { elements: open.elements, theme: saved.theme } : undefined);
}

export function App({ store: given, imageTools, pictureTools = realPictureTools, imageImport = IMAGE_IMPORT_ENABLED }: { store?: EditorStore; /** Replaces the browser's reading of a picture to put on the board (tests). */ pictureTools?: PictureTools; /** Replaces the browser's image decoding and text reading (tests). */ imageTools?: ImageTools; /** Importing a picture; off in production builds (see features.ts). */ imageImport?: boolean }) {
  const store = useMemo(() => given ?? createAppStore(), [given]);
  const gestures = useMemo(() => new Gestures(store), [store]);
  // A store handed in (tests) starts from scratch; the real app restores what was saved.
  const ws = useMemo(() => new WorkspaceStore(store, given ? undefined : (loadWorkspaceData() ?? undefined)), [store, given]);
  const reference = useMemo(() => new ReferenceStore(given || !imageImport ? createMemoryStorage() : createIndexedDbStorage()), [given, imageImport]);
  const importSession = useMemo(() => new ImportSession(store), [store]);
  const tools = useMemo(() => imageTools ?? realImageTools(), [imageTools]);
  const importFlow = useMemo(() => createImportFlow(store, reference, importSession, tools), [store, reference, importSession, tools]);
  const importState = useImportState(importSession);
  const imageInput = useRef<HTMLInputElement>(null);
  const pictureInput = useRef<HTMLInputElement>(null);
  const warnedFull = useRef(false);
  const state = useEditorState(store);
  const { tab } = useWorkspaceState(ws);
  const wsState = ws.getState();
  const fileInput = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const menuKeys = useMenu<HTMLDivElement>(menu, closeMenu);
  const [help, setHelp] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  // Errors stay until closed; information goes away by itself.
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const notify = (text: string, error = false) => setMessage({ text, error });
  const [mathError, setMathError] = useState(false);

  // MathJax is large: it is fetched the first time a board has (or is about to get) a formula.
  const wantsMath = needsMath(state);
  useEffect(() => {
    if (wantsMath) loadMathJax().catch(() => setMathError(true));
  }, [wantsMath]);

  const actions = useMemo(
    () => ({
      save: () => {
        const { elements } = store.getState();
        download('quadro.json', new Blob([serializeScene(elements)], { type: 'application/json' }));
      },
      open: () => fileInput.current?.click(),
    }),
    [store],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '?' && !(e.target instanceof HTMLTextAreaElement)) return setHelp((h) => !h);
      if (ws.getState().tab !== 'board') return;
      if (handleShortcut(e, store, actions)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, ws, actions]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (saveWorkspaceData(ws.snapshot(), state.theme) || warnedFull.current) return;
      warnedFull.current = true;
      notify('O quadro não coube no armazenamento do navegador (imagens grandes ocupam muito) e não será lembrado ao recarregar. Use Menu › Salvar em arquivo.', true);
    }, 300);
    return () => clearTimeout(timer);
  }, [ws, wsState, state.elements, state.theme]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  useEffect(() => {
    if (!message || message.error) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  /** Puts a picture file on the board as an image, in the middle of what is on screen. */
  const insertPicture = async (file: File) => {
    try {
      const picture = await pictureTools.load(file);
      store.insertImage(picture.src, picture.width, picture.height, screenToScene(store.getState().camera, [window.innerWidth / 2, window.innerHeight / 2]));
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível inserir a imagem.', true);
    }
  };

  const exportAs = async (kind: 'svg' | 'png') => {
    setMenu(false);
    const { elements } = store.getState();
    if (elements.length === 0) return notify('O quadro está vazio. Desenhe algo antes de exportar.', true);
    const selected = store.getSelected();
    const exported = sceneToSvg(selected.length ? selected : elements);
    try {
      if (kind === 'svg') download('quadro.svg', new Blob([exported.svg], { type: 'image/svg+xml' }));
      else download('quadro.png', await svgToPngBlob(exported));
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível exportar.', true);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      store.load(parseScene(await file.text()));
      notify(`“${file.name}” aberto.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Não foi possível abrir o arquivo.', true);
    }
  };

  // Each workspace has its own reference picture; leaving one ends its review.
  const activeId = wsState.activeId;
  useEffect(() => {
    importSession.close();
    void reference.switchTo(activeId);
  }, [activeId, importSession, reference]);
  const workspaceIds = wsState.workspaces.map((w) => w.id).join('|');
  useEffect(() => {
    void reference.prune(workspaceIds.split('|'));
  }, [workspaceIds, reference]);
  // The text reader is heavy: let it go once there is nothing to analyse.
  useEffect(() => {
    if (importState.phase === 'idle' || importState.phase === 'error') void tools.dispose?.();
  }, [importState.phase, tools]);
  useEffect(() => () => void reference.flush(), [reference]);

  const dragging = useImageDrop({
    enabled: tab === 'board',
    images: true,
    onImage: (file) => void (imageImport ? importFlow.importFile(file) : insertPicture(file)),
    onNotImage: () => notify('Só dá para soltar uma imagem (PNG, JPG, WebP, GIF ou BMP). Para abrir um quadro salvo, use Menu › Abrir.', true),
    onPlainPaste: (text) => {
      if (store.getState().editing) return;
      // Our own copy leaves an invisible marker on the clipboard, so any other text there came from elsewhere.
      if (text.replace(/[\u200b\s]/g, '') !== '') store.insertText(text, screenToScene(store.getState().camera, [window.innerWidth / 2, window.innerHeight / 2]));
      else store.paste();
    },
  });

  const zoomPercent = Math.round(state.camera.zoom * 100);
  const center: [number, number] = [window.innerWidth / 2, window.innerHeight / 2];

  return (
    <div className={importState.phase === 'review' ? 'app importing' : 'app'} data-theme={state.theme}>
      {tab === 'board' ? (
        <Canvas store={store} gestures={gestures} underlay={imageImport ? <ReferenceLayer reference={reference} /> : undefined} overlay={imageImport ? (zoom) => <SuggestionGhosts session={importSession} zoom={zoom} /> : undefined} />
      ) : (
        <LinksPage ws={ws} />
      )}
      <WorkspaceBar ws={ws} />

      <div className="menu-wrap">
        <button type="button" className="icon-btn" aria-label="Menu" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          <Icon name="menu" />
        </button>
        {menu && (
          <div className="menu" role="menu" {...menuKeys}>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); actions.open(); }}>Abrir… <kbd>Ctrl+O</kbd></button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); actions.save(); }}>Salvar em arquivo <kbd>Ctrl+S</kbd></button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); ws.setTab('board'); pictureInput.current?.click(); }}>Inserir imagem…</button>
            {imageImport && <button type="button" role="menuitem" onClick={() => { setMenu(false); ws.setTab('board'); imageInput.current?.click(); }}>Importar imagem…</button>}
            <button type="button" role="menuitem" onClick={() => exportAs('png')}>Exportar PNG</button>
            <button type="button" role="menuitem" onClick={() => exportAs('svg')}>Exportar SVG</button>
            <hr />
            <button type="button" role="menuitem" onClick={() => { setMenu(false); store.toggleGrid(); }}>{state.grid ? 'Ocultar grade' : 'Mostrar grade'}</button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); store.setTheme(state.theme === 'dark' ? 'light' : 'dark'); }}>
              {state.theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenu(false); setHelp(true); }}>Atalhos <kbd>?</kbd></button>
            <hr />
            <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); store.clear(); }}>Limpar o quadro</button>
          </div>
        )}
      </div>

      {tab === 'board' && <Toolbar store={store} />}
      {tab === 'board' && <PropertiesPanel store={store} />}
      {imageImport && tab === 'board' && <ImportPanel session={importSession} reference={reference} flow={importFlow} store={store} />}

      {tab === 'board' && <div className="bottom-left">
        <button type="button" className="icon-btn" aria-label="Diminuir zoom" onClick={() => store.zoom(1 / 1.2, center)}><Icon name="minus" /></button>
        <button type="button" className="zoom" aria-label="Zoom (clique para voltar a 100%)" onClick={() => store.resetView()}>{zoomPercent}%</button>
        <button type="button" className="icon-btn" aria-label="Aumentar zoom" onClick={() => store.zoom(1.2, center)}><Icon name="plus" /></button>
        <span className="sep" />
        <button type="button" className="icon-btn" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={state.history.past.length === 0} onClick={() => store.undo()}><Icon name="undo" /></button>
        <button type="button" className="icon-btn" aria-label="Refazer" title="Refazer (Ctrl+Shift+Z)" disabled={state.history.future.length === 0} onClick={() => store.redo()}><Icon name="redo" /></button>
      </div>}

      {tab === 'board' && (
        <button type="button" className="links-btn" aria-label={`Links ao lado do quadro (${ws.active().links.length})`} aria-pressed={linksOpen} title="Mostrar os links de estudo ao lado do quadro" onClick={() => setLinksOpen((o) => !o)}>
          Links ({ws.active().links.length})
        </button>
      )}
      {tab === 'board' && linksOpen && <LinksDrawer ws={ws} onClose={() => setLinksOpen(false)} />}
      <button type="button" className="icon-btn help-btn" aria-label="Ajuda e atalhos" onClick={() => setHelp(true)}><Icon name="help" /></button>

      {tab === 'board' && state.elements.length === 0 && !state.editing && (
        <div className="welcome" aria-hidden="true">
          <h1>Quadro com fórmulas</h1>
          <p>Escolha uma ferramenta acima e desenhe. Use <strong>Fórmula</strong> (F) para inserir LaTeX.</p>
        </div>
      )}

      {tab === 'board' && <FormulaDialog store={store} />}
      {help && <HelpDialog imageImport={imageImport} onClose={() => setHelp(false)} />}
      {mathError && <div className="toast" role="alert">Não foi possível carregar o renderizador de fórmulas. As fórmulas não aparecerão.</div>}
      {message?.error && (
        <div className="toast toast-error" role="alert">
          <span>{message.text}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setMessage(null)}>×</button>
        </div>
      )}
      {message && !message.error && <div className="toast" role="status">{message.text}</div>}
      {imageImport && dragging && (
        <div className="drop-hint" role="status">
          Solte a imagem para importar
        </div>
      )}
      <input ref={pictureInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden aria-label="Inserir imagem" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void insertPicture(file); }} />
      {imageImport && <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden aria-label="Importar imagem" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void importFlow.importFile(file); }} />}
      <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Abrir arquivo" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function HelpDialog({ onClose, imageImport }: { onClose: () => void; imageImport: boolean }) {
  const dialog = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Atalhos" {...dialog}>
        <h2>Atalhos</h2>
        <ul className="shortcuts">
          {ALL_TOOLS.map((t) => (
            <li key={t.tool}><kbd>{t.key}</kbd> {t.label}</li>
          ))}
          <li>Forma selecionada: arraste uma das 4 bolinhas ao redor para desenhar uma seta presa a ela</li>
          <li><kbd>Enter</kbd> ou duplo clique: escrever dentro de uma forma ou sobre uma seta</li>
          <li>Menu › <strong>Inserir imagem…</strong> (ou arraste/cole uma imagem) e o botão <strong>Ícones</strong> da barra: figuras para os diagramas</li>
          <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Shift</kbd>+<kbd>Z</kbd> Desfazer / refazer</li>
          <li><kbd>Ctrl</kbd>+<kbd>C</kbd> <kbd>V</kbd> <kbd>D</kbd> Copiar, colar, duplicar (colar também importa uma imagem da área de transferência)</li>
          <li><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> No quadro: percorrer os elementos · <kbd>Enter</kbd> editar texto ou fórmula · <kbd>Esc</kbd> sair</li>
          {imageImport && <li>Menu › <strong>Importar imagem…</strong>, ou arraste uma imagem para a tela: transforma um diagrama em imagem (PNG, JPG…) em formas, setas e textos para revisar</li>}
          <li><kbd>Q</kbd> Manter a ferramenta ativa (cadeado)</li>
          <li><kbd>Delete</kbd> Apagar · <kbd>Setas</kbd> Mover</li>
          <li><kbd>Shift</kbd> Proporção fixa / ângulos de 15°</li>
          <li><kbd>Espaço</kbd> + arrastar, ou roda do mouse: mover o quadro</li>
          <li><kbd>Ctrl</kbd> + roda do mouse: zoom</li>
          <li>Duplo clique em texto ou fórmula: editar</li>
        </ul>
        <div className="actions"><button type="button" className="primary" onClick={onClose}>Fechar</button></div>
      </div>
    </div>
  );
}
