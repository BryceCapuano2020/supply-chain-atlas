import './styles/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { ErrorBoundary } from './shell/ErrorBoundary';
import './styles/global.css';
import './shell/shell.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

// The app mounts into its own element inside #root. The static skeleton that the build writes into #root
// stays on screen until the app has its content, and the app removes it (App.tsx), so the first text does
// not wait for the script and nothing flashes between the two.
const container = document.createElement('div');
container.id = 'app';
root.append(container);

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
