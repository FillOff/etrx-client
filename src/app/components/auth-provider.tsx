'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  FormEvent,
  useRef,
} from 'react';
import {
  getSession,
  guest,
  login,
  loginWithDl,
  loginWithDlCookie,
  logout as logoutRequest,
  logoutEverywhere,
  Session,
  isDlAutoLoginEnabled,
  setDlAutoLoginEnabled,
  subscribeToSession,
  getCurrentSession,
  loadSettings,
} from '../services/auth';
import { flushProblemPreferences } from '../services/problem-preferences';
import { flushLadderPreferences } from '../services/ladder-preferences';
import i18next, { changeLanguage } from '../../i18n/client';
import { applyTheme } from '../services/ui-settings';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from './toast';
import styles from './auth.module.css';
import { authLimits } from '../constants/auth-limits';

const dlLoginUrl = process.env.NEXT_PUBLIC_DL_LOGIN_URL || 'https://dl.gsu.by/';
const dlReturnParam = process.env.NEXT_PUBLIC_DL_RETURN_PARAM || '';
const dlPendingKey = 'etrx.auth.dlPending';
const dlPendingTtlMs = 30 * 60 * 1000;
const dlSessionParam = 'dlSession';

function isDlLoginPending() {
  try {
    const value = Number(localStorage.getItem(dlPendingKey));
    return Number.isFinite(value) && value > Date.now() - dlPendingTtlMs;
  } catch {
    return false;
  }
}

function setDlLoginPending(pending: boolean) {
  try {
    if (pending) localStorage.setItem(dlPendingKey, String(Date.now()));
    else localStorage.removeItem(dlPendingKey);
  } catch {}
}

function redirectToDl() {
  setDlLoginPending(true);
  const target = new URL(dlLoginUrl, window.location.href);
  if (dlReturnParam)
    target.searchParams.set(dlReturnParam, window.location.href);
  window.location.assign(target.toString());
}

interface AuthContextValue extends Session {
  loading: boolean;
  openLogin: () => void;
  openAccount: () => void;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;
}
const AuthContext = createContext<AuthContextValue>({
  ...guest,
  loading: true,
  openLogin: () => {},
  openAccount: () => {},
  logout: async () => {},
  logoutEverywhere: async () => {},
});
export const useAuth = () => useContext(AuthContext);

type LoginMode = 'login' | 'dl';

function takeDlSessionFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const value = url.searchParams.get(dlSessionParam);
  if (!value) return null;
  url.searchParams.delete(dlSessionParam);
  window.history.replaceState(window.history.state, '', url.toString());
  return value;
}

export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useTranslation('account');
  const [session, setSession] = useState<Session>(guest);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>('dl');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const sessionVersion = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setPassword('');
  }, []);
  const openLogin = useCallback(() => {
    reset();
    setMode('dl');
    setOpen(true);
  }, [reset]);
  const openAccount = useCallback(() => router.push('/profile'), [router]);

  useEffect(
    () =>
      subscribeToSession((value) => {
        sessionVersion.current++;
        setSession(value);
      }),
    [],
  );
  useEffect(() => {
    let active = true;
    const version = ++sessionVersion.current;
    const dlSession = takeDlSessionFromUrl();
    const dlPending = !dlSession && isDlLoginPending();
    const start = async (): Promise<Session> => {
      if (dlSession) return loginWithDl(dlSession);
      const current = await getSession();
      if (current.authenticated) return current;
      if (!dlPending) {
        if (!isDlAutoLoginEnabled()) return current;
        const auto = await loginWithDlCookie().catch(() => null);
        return auto ?? current;
      }
      const value = await loginWithDlCookie();
      setDlLoginPending(false);
      return value ?? current;
    };
    start()
      .then((value) => {
        if (active && version === sessionVersion.current) setSession(value);
      })
      .catch((err) => {
        if (!active || version !== sessionVersion.current) return;
        if (dlSession || dlPending) {
          setDlLoginPending(false);
          setMode('dl');
          setOpen(true);
          toast.error((err as Error).message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (inFlight.current || loading) return;
      const version = ++sessionVersion.current;
      getSession()
        .then(async (value) => {
          if (
            !value.authenticated &&
            (isDlLoginPending() || isDlAutoLoginEnabled())
          ) {
            const dl = await loginWithDlCookie().catch(() => null);
            if (dl) {
              setDlLoginPending(false);
              setOpen(false);
              return dl;
            }
          }
          return value;
        })
        .then((value) => {
          if (active && version === sessionVersion.current) setSession(value);
        })
        .catch(() => {
          // Keep the last confirmed session on a transient network failure.
        });
    };
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      active = false;
    };
  }, [loading]);
  useEffect(() => {
    if (!session.userId) return;
    loadSettings()
      .then((value) => {
        if (value?.language && value.language !== i18next.language)
          changeLanguage(value.language);
        if (value?.theme) applyTheme(value.theme);
      })
      .catch(() => {});
  }, [session.userId]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open, mode]);

  const runLogout = async (everywhere: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    sessionVersion.current++;
    try {
      try {
        await flushFilters(session.userId);
      } catch {
        toast.error(t('login.flushFailed'));
        return;
      }
      await (everywhere ? logoutEverywhere() : logoutRequest());
      setDlAutoLoginEnabled(false);
      setSession(guest);
      reset();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      inFlight.current = false;
    }
  };
  const logout = () => runLogout(false);
  const logoutAll = () => runLogout(true);

  const authenticate = async (selected: LoginMode) => {
    if (inFlight.current) return;
    inFlight.current = true;
    sessionVersion.current++;
    setBusy(true);
    try {
      let value: Session;
      if (selected === 'dl') {
        const dl = await loginWithDlCookie();
        if (!dl) {
          redirectToDl();
          return;
        }
        setDlLoginPending(false);
        value = dl;
      } else value = await login(email.trim(), password);
      setDlAutoLoginEnabled(true);
      setSession(value);
      reset();
      setOpen(false);
      await loadSettings().catch(() => null);
      if (!getCurrentSession().handle) openAccount();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void authenticate(mode);
  };

  const switchMode = (next: LoginMode) => {
    reset();
    setMode(next);
  };

  return (
    <AuthContext.Provider
      value={{
        ...session,
        loading,
        openLogin,
        openAccount,
        logout,
        logoutEverywhere: logoutAll,
      }}
    >
      {children}
      {open && (
        <div className={styles.overlay}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            className={styles.dialog}
          >
            <h2 id="auth-title">
              {mode === 'dl' ? t('login.titleDl') : t('login.titleLogin')}
            </h2>
            <div className={styles.tabs} role="tablist">
              {(
                [
                  ['dl', t('login.tabDl')],
                  ['login', t('login.tabLogin')],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={mode === value}
                  className={mode === value ? styles.activeTab : ''}
                  disabled={busy}
                  onClick={() => switchMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <form onSubmit={submit}>
              {mode !== 'dl' ? (
                <>
                  <label>
                    Email
                    <input
                      ref={inputRef}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      maxLength={authLimits.maxLoginEmailLength}
                      autoComplete="username"
                      disabled={busy || loading}
                    />
                  </label>
                  <label>
                    {t('login.password')}
                    <input
                      type="password"
                      required
                      maxLength={authLimits.maxPasswordLength}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <p>{t('login.emailHint')}</p>
                </>
              ) : (
                <>
                  <p>{busy ? t('login.dlRedirect') : t('login.dlHint')}</p>
                </>
              )}
              <button type="submit" disabled={busy || loading}>
                {busy
                  ? t('login.wait')
                  : mode === 'dl'
                    ? t('login.loginDl')
                    : t('login.login')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  reset();
                  setOpen(false);
                }}
              >
                {t('login.continue')}
              </button>
            </form>
          </section>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export async function flushFilters(owner: string | null) {
  await flushProblemPreferences(owner);
  await flushLadderPreferences(owner);
}
