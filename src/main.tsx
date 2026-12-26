import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/outfit/latin-700.css';
import '@fontsource/outfit/latin-800.css';
import '@fontsource/outfit/latin-900.css';
import '@fontsource/m-plus-rounded-1c/japanese-800.css';
import App from './App';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Maiterial Net render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            background: '#0F1419',
            color: '#F8FAFC',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '420px',
              width: '100%',
              background: '#1A2332',
              borderRadius: '20px',
              padding: '24px',
              textAlign: 'center',
              border: '1px solid rgba(148,163,184,0.25)',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>Maiterial Net Recovery</h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.88rem', color: '#CBD5E1' }}>
              {this.state.error.message || 'An unexpected display error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('mdxm_backend_url');
                  sessionStorage.removeItem('mdxm_session_token');
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
              style={{
                background: '#38BDF8',
                color: '#082F49',
                border: 'none',
                borderRadius: '999px',
                padding: '10px 20px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reset Server URL &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
