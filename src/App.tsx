import { Radio } from "lucide-react";

function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <Radio size={20} strokeWidth={1.75} />
        <h1>PULSAR</h1>
        <span className="app-subtitle">Scientific Neutron Star Simulator</span>
      </header>
      <main className="app-main">
        <p className="app-placeholder">
          Awaiting Phase 2 scientific specification before physics modules are implemented.
        </p>
      </main>
    </div>
  );
}

export default App;
