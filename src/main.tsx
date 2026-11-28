import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store/store';
import { LocalRepository } from './services/repository';
import './styles.css';

function Root() {
  const repository = useMemo(() => new LocalRepository(), []);
  return (
    <StoreProvider repository={repository}>
      <App />
    </StoreProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
