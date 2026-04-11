import { useState } from 'react';
import {
  LayoutDashboard,
  Kanban,
  CalendarDays,
  Calendar,
  FlaskConical,
  Users,
  Settings,
  Layers,
  HelpCircle,
} from 'lucide-react';
import { useCurrentView } from '../lib/store';
import type { ViewMode } from '../lib/types';
import { Help } from './Help';

const navItems: { id: ViewMode; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
  { id: 'pipeline', label: 'Pipeline', icon: <Kanban size={20} /> },
  { id: 'calendar', label: 'Calendar', icon: <Calendar size={20} /> },
  { id: 'timeline', label: 'Timeline', icon: <CalendarDays size={20} /> },
  { id: 'simulator', label: 'What-If', icon: <FlaskConical size={20} /> },
  { id: 'resources', label: 'Resources', icon: <Users size={20} /> },
  { id: 'settings', label: 'Settings', icon: <Settings size={20} /> },
];

export function Sidebar() {
  const { view, setView } = useCurrentView();
  const [showHelp, setShowHelp] = useState(false);

  return (
    <>
      <aside className="fixed left-0 top-0 h-screen w-64 bg-deep border-r border-white/5 flex flex-col">
        {/* Logo */}
        <div className="p-6 border-b border-white/5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
              <Layers className="text-accent" size={22} />
            </div>
            <div>
              <h1 className="font-semibold text-bright text-lg tracking-tight">Pipeline</h1>
              <p className="text-xs text-subtle font-mono">Content Planner</p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => setView(item.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 ${
                    view === item.id
                      ? 'bg-accent/20 text-accent'
                      : 'text-subtle hover:text-text hover:bg-white/5'
                  }`}
                >
                  {item.icon}
                  <span className="font-medium">{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {/* Footer */}
        <div className="p-4 border-t border-white/5 space-y-3">
          <button
            onClick={() => setShowHelp(true)}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-subtle hover:text-text hover:bg-white/5 transition-all"
          >
            <HelpCircle size={20} />
            <span className="font-medium">Help & Guide</span>
          </button>
          <div className="px-4 py-3 rounded-lg bg-surface">
            <p className="text-xs text-subtle font-mono">Today</p>
            <p className="text-lg font-semibold text-bright">
              {new Date().toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </p>
          </div>
        </div>
      </aside>

      {showHelp && <Help onClose={() => setShowHelp(false)} />}
    </>
  );
}
