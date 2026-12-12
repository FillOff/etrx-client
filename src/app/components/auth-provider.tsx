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
  register,
  Session,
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
import styles from './auth.module.css';
import { authLimits, passwordPattern } from '../constants/auth-limits';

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

type LoginMode = 'login' | 'register' | 'dl';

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
  const passwordHint = t('password.hint', {
    min: authLimits.minPasswordLength,
    max: authLimits.maxPasswordLength,
  });
  const [session, setSession] = useState<Session>(guest);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [mode, setMode] = useState<LoginMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const sessionVersion = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setPassword('');
    setRepeat('');
    setError('');
  }, []);
  const openLogin = useCallback(() => {
    reset();
    setMode('login');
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
      if (current.authenticated || !dlPending) return current;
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
          setError((err as Error).message);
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
          if (!value.authenticated && isDlLoginPending()) {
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
        await flushFilters(session.handle);
      } catch {
        setLogoutError(t('login.flushFailed'));
        return;
      }
      await (everywhere ? logoutEverywhere() : logoutRequest());
      setSession(guest);
      reset();
    } catch (err) {
      setLogoutError((err as Error).message);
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
    setError('');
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
      } else if (selected === 'register') {
        if (password !== repeat) throw new Error(t('password.mismatch'));
        value = await register(email.trim(), password);
      } else value = await login(email.trim(), password);
      setSession(value);
      reset();
      setOpen(false);
      await loadSettings().catch(() => null);
      if (!getCurrentSession().handle) openAccount();
    } catch (err) {
      setError((err as Error).message);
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
    if (next === 'dl') void authenticate('dl');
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
      {logoutError && (
        <div className={styles.overlay}>
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="logout-error"
            className={styles.dialog}
          >
            <p id="logout-error">{logoutError}</p>
            <button type="button" onClick={() => setLogoutError('')}>
              {t('login.close')}
            </button>
          </section>
        </div>
      )}
      {open && (
        <div className={styles.overlay}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            className={styles.dialog}
          >
            <h2 id="auth-title">
              {mode === 'register'
                ? t('login.titleRegister')
                : mode === 'dl'
                  ? t('login.titleDl')
                  : t('login.titleLogin')}
            </h2>
            <div className={styles.tabs} role="tablist">
              {(
                [
                  ['login', t('login.tabLogin')],
                  ['register', t('login.tabRegister')],
                  ['dl', t('login.tabDl')],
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
                      maxLength={authLimits.maxEmailLength}
                      autoComplete="username"
                      disabled={busy || loading}
                    />
                  </label>
                  <label>
                    {t('login.password')}
                    <input
                      type="password"
                      required
                      {...(mode === 'register'
                        ? {
                            minLength: authLimits.minPasswordLength,
                            pattern: passwordPattern,
                            title: passwordHint,
                          }
                        : {})}
                      maxLength={authLimits.maxPasswordLength}
                      autoComplete={
                        mode === 'register'
                          ? 'new-password'
                          : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  {mode === 'register' && (
                    <>
                      <label>
                        {t('login.repeat')}
                        <input
                          type="password"
                          required
                          maxLength={authLimits.maxPasswordLength}
                          autoComplete="new-password"
                          value={repeat}
                          onChange={(e) => setRepeat(e.target.value)}
                          disabled={busy}
                        />
                      </label>
                      <p>{passwordHint}</p>
                    </>
                  )}
                </>
              ) : (
                <>
                  <p>{busy ? t('login.dlRedirect') : t('login.dlRetry')}</p>
                </>
              )}
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || loading}>
                {busy
                  ? t('login.wait')
                  : mode === 'register'
                    ? t('login.register')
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

export async function flushFilters(handle: string | null) {
  await flushProblemPreferences(handle);
  await flushLadderPreferences(handle);
}
