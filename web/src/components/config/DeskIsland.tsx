import { useConfigUI } from '../../configStore';
import { Glyph } from './glyphs';

/** Sidebar entry for the Web3 desk (Hedera, ENS, 3D office). */
export function DeskIsland() {
  const view = useConfigUI((s) => s.view);
  const active = view === 'desk';
  const open = () => useConfigUI.getState().setView(active ? 'chat' : 'desk');
  return (
    <button
      type="button"
      className={`sidebar-island${active ? ' is-active' : ''}`}
      onClick={open}
      title="Web3 Desk (⌘⇧D)"
      aria-pressed={active}
    >
      <span className="sidebar-island__icon"><Glyph name="desk" size={18} /></span>
      <span className="sidebar-island__label">Web3 Desk</span>
    </button>
  );
}