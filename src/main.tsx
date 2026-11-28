import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store/store';
import { LocalRepository } from './services/repository';
import './styles.css';
import { AuthProvider, useAuth } from './auth/auth';
import { Login } from './screens/Login';

function Root() {
  const repository = useMemo(() => new LocalRepository(), []);
  const { session } = useAuth();
  if (!session) return <Login />;
  return (
    <StoreProvider repository={repository}>
      <App />
    </StoreProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <Root />
    </AuthProvider>
  </StrictMode>,
);
