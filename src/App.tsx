import { useState } from 'react';
import { AppProvider, useCurrentView } from './lib/store';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { Pipeline } from './components/Pipeline';
import { Calendar } from './components/Calendar';
import { Timeline } from './components/Timeline';
import { Simulator } from './components/Simulator';
import { Resources } from './components/Resources';
import { Settings } from './components/Settings';
import { Welcome, useWelcome } from './components/Welcome';

function AppContent() {
  const { view } = useCurrentView();
  const { seen } = useWelcome();
  const [showWelcome, setShowWelcome] = useState(!seen);

  const renderView = () => {
    switch (view) {
      case 'dashboard':
        return <Dashboard />;
      case 'pipeline':
        return <Pipeline />;
      case 'calendar':
        return <Calendar />;
      case 'timeline':
        return <Timeline />;
      case 'simulator':
        return <Simulator />;
      case 'resources':
        return <Resources />;
      case 'settings':
        return <Settings />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="flex min-h-screen bg-void">
      {showWelcome && <Welcome onComplete={() => setShowWelcome(false)} />}
      <Sidebar />
      <main className="flex-1 ml-64 p-8 grid-pattern noise">
        <div className="relative z-10">{renderView()}</div>
      </main>
    </div>
  );
}

function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

export default App;
