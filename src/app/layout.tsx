import { Suspense, useId } from 'react';
import { Sidebar } from './components/sidebar';
import LanguageGate from './components/language-gate';
import './globals.css';
import Header from './components/Header';
import AuthProvider from './components/auth-provider';
import GizmoSpinner from './components/gizmo-spinner';
import { Toaster } from './components/toast';

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const sidebarId = useId();

  return (
    <html suppressHydrationWarning>
      <title>ETRX</title>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('etrx.ui.theme.v1');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}",
          }}
        />
        <Suspense fallback={<GizmoSpinner />}>
          <LanguageGate>
            <AuthProvider>
              <Header />
              <Sidebar sidebarId={sidebarId} />
              {children}
              <Toaster />
            </AuthProvider>
          </LanguageGate>
        </Suspense>
      </body>
    </html>
  );
}
