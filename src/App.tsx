/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { LoginScreen } from './components/LoginScreen';
import { OfficerPortal } from './components/OfficerPortal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PublicHomePage } from './components/PublicHomePage';
import { StudentPortal } from './components/StudentPortal';
import { useLiveSocket } from './hooks/useLiveSocket';
import { setAuthToken } from './lib/api';
import type { AuthUser } from './types';

function parseScanTokenFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/scan\/([^/?#]+)/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const [pendingScanToken, setPendingScanToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseScanTokenFromPath(window.location.pathname) : null
  );
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [socketVersion, setSocketVersion] = useState(0);
  const [roleScanDeniedNotice, setRoleScanDeniedNotice] = useState<string | null>(null);

  const navigate = useCallback((nextPath: string, replace = false) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState({}, '', nextPath);
      } else {
        window.history.pushState({}, '', nextPath);
      }
    }
    setPathname(nextPath);
    const scanned = parseScanTokenFromPath(nextPath);
    if (scanned) {
      setPendingScanToken(scanned);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = window.location.pathname || '/';
      setPathname(next);
      setPendingScanToken(parseScanTokenFromPath(next));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep <meta name="robots"> and <link rel="canonical"> synchronized with route visibility
  useEffect(() => {
    const isPublicHome = !user && pathname === '/' && !pendingScanToken;
    const robotsValue = isPublicHome ? 'index, follow' : 'noindex, nofollow';

    let robotsMeta = document.querySelector('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', robotsValue);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    const baseOrigin = window.location.origin;
    canonical.setAttribute('href', isPublicHome ? `${baseOrigin}/` : `${baseOrigin}${pathname}`);
  }, [user, pathname, pendingScanToken]);

  const handleAuthenticated = useCallback(
    (nextToken: string, nextUser: AuthUser) => {
      setAuthToken(nextToken);
      setToken(nextToken);
      setUser(nextUser);

      if (pendingScanToken && nextUser.role !== 'officer') {
        setRoleScanDeniedNotice(
          'Student QR ID scanning (/scan/*) is restricted to authorized Guard/Officer accounts.'
        );
        setPendingScanToken(null);
      } else {
        setRoleScanDeniedNotice(null);
      }

      navigate('/portal', true);
    },
    [navigate, pendingScanToken]
  );

  const handleLogout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setPendingScanToken(null);
    setRoleScanDeniedNotice(null);
    navigate('/', true);
  }, [navigate]);

  const handleConsumeInitialScanToken = useCallback(() => {
    setPendingScanToken(null);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/scan/')) {
      window.history.replaceState({}, '', '/portal');
      setPathname('/portal');
    }
  }, []);

  useLiveSocket(token, () => {
    setSocketVersion((v) => v + 1);
  });

  // Public discoverable homepage when unauthenticated on "/"
  if (!user || !token) {
    if (pathname === '/' && !pendingScanToken) {
      return (
        <>
          <PublicHomePage onOpenPortal={() => navigate('/login')} />
          <OfflineIndicator />
        </>
      );
    }

    return (
      <>
        <LoginScreen
          onAuthenticated={handleAuthenticated}
          notice={
            pendingScanToken
              ? 'Sign in with an Officer or Guard account to verify the scanned student ID card.'
              : null
          }
          onBackHome={() => {
            setPendingScanToken(null);
            navigate('/');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      {roleScanDeniedNotice && (
        <div
          role="alert"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs font-semibold text-amber-900"
        >
          {roleScanDeniedNotice}{' '}
          <button
            type="button"
            onClick={() => setRoleScanDeniedNotice(null)}
            className="ml-2 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {user.role === 'admin' ? (
        <AdminPortal user={user} onLogout={handleLogout} socketVersion={socketVersion} />
      ) : user.role === 'officer' ? (
        <OfficerPortal
          user={user}
          onLogout={handleLogout}
          socketVersion={socketVersion}
          initialScanToken={pendingScanToken}
          onConsumeInitialScanToken={handleConsumeInitialScanToken}
        />
      ) : (
        <StudentPortal user={user} onLogout={handleLogout} socketVersion={socketVersion} />
      )}
      <OfflineIndicator />
    </>
  );
}
