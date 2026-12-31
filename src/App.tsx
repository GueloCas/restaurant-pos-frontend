import { BrowserRouter } from 'react-router-dom';
import { AppStatus } from './components/AppStatus';
import { AuthProvider } from './context/AuthProvider';
import { RealtimeProvider } from './context/RealtimeProvider';
import { PageRouter } from './routes/PageRouter.tsx';

export default function App() {
  return (
    <AuthProvider>
      <AppStatus />
      <RealtimeProvider>
        <BrowserRouter>
          <PageRouter />
        </BrowserRouter>
      </RealtimeProvider>
    </AuthProvider>
  );
}
