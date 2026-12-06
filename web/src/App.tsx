import { lazy, Suspense, useEffect, useState } from 'react';
import { startEvents } from './lib/events';
import { isConnectedMessage } from './lib/api';
import { useStore } from './store';
import { ChatView } from './components/ChatView';
import { ComputerViewer } from './components/ComputerViewer';
import { DetailsPanel } from './components/DetailsPanel';
import { Sidebar } from './components/Sidebar';
import { SignIn } from './components/SignIn';
import { ConnectAppsModal } from './components/modals/ConnectAppsModal';
import { CreateBotModal } from './components/modals/CreateBotModal';
import { CreateGroupModal } from './components/modals/CreateGroupModal';
import { SearchModal } from './components/modals/SearchModal';
import { ConfigLayer } from './components/config/ConfigLayer';
import { TasksView } from './components/config/TasksView';
import { useConfigUI } from './configStore';
import { loadEnsParent } from './lib/ensParent';
const DeskView = lazy(() => import('./desk/DeskView').then((m) => ({ default: m.DeskView })));

function Shell() {
  const detailsOpen = useStore((s) => s.detailsOpen);
  const modal = useStore((s) => s.modal);
  const viewerOpen = useStore((s) => s.viewerOpen);
  const collapsed = useStore((s) => s.sidebarCollapsed);
  const hasBot = useStore((s) => !!s.selectedBotId);
  const view = useConfigUI((s) => s.view);

  useEffect(() => {
    const st = useStore.getState();
    loadEnsParent().catch(console.error);
    st.loadBots().catch(console.error);
    st.loadComputer().catch(console.error);
    const stop = startEvents();
    // OAuth popups post back here; refresh connection-dependent views and the open transcript.
    const onMsg = (e: MessageEvent) => {
      if (!isConnectedMessage(e)) return;
      const s = useStore.getState();
      s.set({ connectionsVersion: s.connectionsVersion + 1 });
      if (s.selectedBotId) s.loadRows(s.selectedBotId).catch(() => {});
    };
    window.addEventListener('message', onMsg);
    return () => { stop(); window.removeEventListener('message', onMsg); };
  }, []);

  // Global shortcuts: ⌘K search, ⌘B sidebar, ⇧⌘, details, ⌘N new bot.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const st = useStore.getState();
      const key = e.key.toLowerCase();
      if (key === 'k') { e.preventDefault(); st.setModal(st.modal === 'search' ? null : 'search'); }
      else if (key === 'b') { e.preventDefault(); st.set({ sidebarCollapsed: !st.sidebarCollapsed }); }
      else if (e.shiftKey && key === 'd') { e.preventDefault(); useConfigUI.getState().setView('desk'); }
      else if (e.shiftKey && (key === ',' || key === '<')) { e.preventDefault(); st.set({ detailsOpen: !st.detailsOpen }); }
      else if (key === ',') { e.preventDefault(); useConfigUI.getState().openAppSettings(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className={`app${collapsed ? ' is-sidebar-collapsed' : ''}${detailsOpen && hasBot && view === 'chat' ? ' has-details' : ''}`}>
      <Sidebar />
      {view === 'tasks' ? (
        <TasksView />
      ) : view === 'desk' ? (
        <Suspense fallback={<div className="boot" aria-busy>Loading desk…</div>}>
          <DeskView />
        </Suspense>
      ) : (
        <ChatView />
      )}
      {detailsOpen && hasBot && view === 'chat' && <DetailsPanel />}
      {modal === 'create' && <CreateBotModal />}
      {modal === 'group' && <CreateGroupModal />}
      {modal === 'search' && <SearchModal />}
      {modal === 'apps' && <ConnectAppsModal />}
      {viewerOpen && <ComputerViewer />}
      <ConfigLayer />
    </div>
  );
}

export function App() {
  const authChecked = useStore((s) => s.authChecked);
  const user = useStore((s) => s.user);
  const [bootSlow, setBootSlow] = useState(false);
  useEffect(() => { useStore.getState().checkAuth(); }, []);
  useEffect(() => {
    if (authChecked) return;
    const t = window.setTimeout(() => setBootSlow(true), 10_000);
    return () => window.clearTimeout(t);
  }, [authChecked]);
  if (!authChecked) {
    return (
      <div className="boot">
        {bootSlow ? (
          <div className="boot__hint">
            <p>Still loading? Cloud Agent port previews often stop at an <strong>access token</strong> page first.</p>
            <p>
              In Cursor, open this agent run → <strong>Ports</strong> (5173) → copy the access token, submit it on the
              preview login screen, then hard-refresh (Ctrl+Shift+R).
            </p>
            <p>
              Or use the built app on port <strong>8787</strong> (<code>npm run preview:cloud</code>) and forward that port instead.
            </p>
          </div>
        ) : null}
      </div>
    );
  }
  return user ? <Shell /> : <SignIn />;
}
