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
  changePassword,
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
  linkCodeforces,
  loadSettings,
  suggestedHandle,
  unlinkCodeforces,
  updateEmail,
  updateUserRole,
} from '../services/auth';
import { flushProblemPreferences } from '../services/problem-preferences';
import { flushLadderPreferences } from '../services/ladder-preferences';
import { syncProgress } from '../services/problems';
import i18next, { changeLanguage } from '../../i18n/client';
import styles from './auth.module.css';
import {
  authLimits,
  handlePattern,
  passwordPattern,
} from '../constants/auth-limits';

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
}
const AuthContext = createContext<AuthContextValue>({
  ...guest,
  loading: true,
  openLogin: () => {},
  openAccount: () => {},
  logout: async () => {},
});
export const useAuth = () => useContext(AuthContext);

type LoginMode = 'login' | 'register' | 'dl';

const passwordHint = `От ${authLimits.minPasswordLength} до ${authLimits.maxPasswordLength} символов, заглавная и строчная латинские буквы и цифра.`;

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
  const [session, setSession] = useState<Session>(guest);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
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
  const openAccount = useCallback(() => setAccountOpen(true), []);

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
      })
      .catch(() => {});
  }, [session.userId]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open, mode]);

  const flushFilters = async (handle: string | null) => {
    await flushProblemPreferences(handle);
    await flushLadderPreferences(handle);
  };

  const runLogout = async (everywhere: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    sessionVersion.current++;
    try {
      try {
        await flushFilters(session.handle);
      } catch {
        setLogoutError(
          'Не удалось сохранить фильтры. Проверьте соединение и повторите выход.',
        );
        return;
      }
      await (everywhere ? logoutEverywhere() : logoutRequest());
      setSession(guest);
      setAccountOpen(false);
      reset();
    } catch (err) {
      setLogoutError((err as Error).message);
    } finally {
      inFlight.current = false;
    }
  };
  const logout = () => runLogout(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    sessionVersion.current++;
    setBusy(true);
    setError('');
    try {
      let value: Session;
      if (mode === 'dl') {
        const dl = await loginWithDlCookie();
        if (!dl) {
          redirectToDl();
          return;
        }
        setDlLoginPending(false);
        value = dl;
      } else if (mode === 'register') {
        if (password !== repeat) throw new Error('Пароли не совпадают.');
        value = await register(email.trim(), password);
      } else value = await login(email.trim(), password);
      setSession(value);
      reset();
      setOpen(false);
      await loadSettings().catch(() => null);
      if (!getCurrentSession().handle) setAccountOpen(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const switchMode = (next: LoginMode) => {
    reset();
    setMode(next);
  };

  return (
    <AuthContext.Provider
      value={{ ...session, loading, openLogin, openAccount, logout }}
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
              Закрыть
            </button>
          </section>
        </div>
      )}
      {accountOpen && session.authenticated && (
        <AccountDialog
          session={session}
          onClose={() => setAccountOpen(false)}
          onLogoutEverywhere={() => void runLogout(true)}
          flushFilters={flushFilters}
        />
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
                ? 'Регистрация в ETRX'
                : mode === 'dl'
                  ? 'Вход через DL'
                  : 'Вход в ETRX'}
            </h2>
            <div className={styles.tabs} role="tablist">
              {(
                [
                  ['login', 'Вход'],
                  ['register', 'Регистрация'],
                  ['dl', 'Через DL'],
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
                    Пароль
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
                        Повторите пароль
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
                  <p>
                    Нажмите «Войти через DL». Если вы ещё не вошли в DL,
                    откроется страница входа DL. После входа вернитесь на ETRX,
                    и вход завершится автоматически.
                  </p>
                  <p>
                    Если у вас уже есть аккаунт ETRX с тем же email, вход
                    привяжется к нему.
                  </p>
                </>
              )}
              {error && (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || loading}>
                {busy
                  ? 'Подождите…'
                  : mode === 'register'
                    ? 'Зарегистрироваться'
                    : mode === 'dl'
                      ? 'Войти через DL'
                      : 'Войти'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  reset();
                  setOpen(false);
                }}
              >
                Продолжить без входа
              </button>
            </form>
          </section>
        </div>
      )}
    </AuthContext.Provider>
  );
}

function AccountDialog({
  session,
  onClose,
  onLogoutEverywhere,
  flushFilters,
}: {
  session: Session;
  onClose: () => void;
  onLogoutEverywhere: () => void;
  flushFilters: (handle: string | null) => Promise<void>;
}) {
  const [handle, setHandle] = useState(
    session.handle ??
      (session.userId ? suggestedHandle(session.userId) : null) ??
      '',
  );
  const [email, setEmail] = useState(session.email ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [roleUserId, setRoleUserId] = useState('');
  const [role, setRole] = useState<'User' | 'Admin'>('Admin');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setMessage(await action());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveHandle = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const next = handle.trim();
      if (next === session.handle) return 'Хэндл уже привязан.';
      if (
        session.handle &&
        !window.confirm(
          'При смене хэндла прогресс по задачам и отложенные задачи будут сброшены. Продолжить?',
        )
      )
        return '';
      await flushFilters(session.handle).catch(() => {});
      const linked = await linkCodeforces(next);
      setHandle(linked);
      await syncProgress().catch(() => null);
      return `Хэндл ${linked} привязан.`;
    });
  };
  const removeHandle = () => {
    if (
      !window.confirm(
        'Отвязать хэндл Codeforces? Прогресс по задачам и отложенные задачи будут сброшены.',
      )
    )
      return;
    void run(async () => {
      await flushFilters(session.handle).catch(() => {});
      await unlinkCodeforces();
      setHandle('');
      return 'Хэндл отвязан.';
    });
  };
  const saveEmail = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await updateEmail(email);
      return 'Email сохранён.';
    });
  };
  const savePassword = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (newPassword !== repeat) throw new Error('Пароли не совпадают.');
      await changePassword(currentPassword || null, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setRepeat('');
      return 'Пароль изменён. Остальные сессии завершены.';
    });
  };
  const saveRole = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const user = await updateUserRole(roleUserId.trim(), role);
      return `Роль пользователя ${user?.email ?? user?.username ?? roleUserId} теперь ${user?.role ?? role}.`;
    });
  };

  return (
    <div className={styles.overlay}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        className={styles.dialog}
      >
        <h2 id="account-title">Аккаунт</h2>
        {!session.handle && (
          <p className={styles.notice}>
            Укажите хэндл Codeforces: без него не работают прогресс по задачам,
            отметки «отложено» и сохранение фильтров.
          </p>
        )}
        <form onSubmit={saveHandle}>
          <label>
            Хэндл Codeforces
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              required
              maxLength={authLimits.maxHandleLength}
              pattern={handlePattern}
              title="Латинские буквы, цифры, «_», «-» и «.»"
              autoComplete="nickname"
              disabled={busy}
            />
          </label>
          <button type="submit" disabled={busy}>
            {session.handle ? 'Сменить хэндл' : 'Привязать хэндл'}
          </button>
          {session.handle && (
            <button type="button" disabled={busy} onClick={removeHandle}>
              Отвязать хэндл
            </button>
          )}
        </form>

        <h3 className={styles.subtitle}>Email</h3>
        <form onSubmit={saveEmail}>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={authLimits.maxEmailLength}
              autoComplete="email"
              disabled={busy}
            />
          </label>
          <button type="submit" disabled={busy}>
            Сохранить email
          </button>
        </form>

        <h3 className={styles.subtitle}>Пароль</h3>
        <form onSubmit={savePassword}>
          <label>
            Текущий пароль (если пароль уже задан)
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              maxLength={authLimits.maxPasswordLength}
              autoComplete="current-password"
              disabled={busy}
            />
          </label>
          <label>
            Новый пароль
            <input
              type="password"
              required
              minLength={authLimits.minPasswordLength}
              maxLength={authLimits.maxPasswordLength}
              pattern={passwordPattern}
              title={passwordHint}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              disabled={busy}
            />
          </label>
          <label>
            Повторите новый пароль
            <input
              type="password"
              required
              maxLength={authLimits.maxPasswordLength}
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              autoComplete="new-password"
              disabled={busy}
            />
          </label>
          <p>{passwordHint}</p>
          <button type="submit" disabled={busy}>
            Сменить пароль
          </button>
        </form>

        {session.isAdmin && (
          <>
            <h3 className={styles.subtitle}>Роль пользователя</h3>
            <form onSubmit={saveRole}>
              <label>
                ID пользователя (GUID)
                <input
                  value={roleUserId}
                  onChange={(e) => setRoleUserId(e.target.value)}
                  required
                  pattern="[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}"
                  autoComplete="off"
                  disabled={busy}
                />
              </label>
              <label>
                Роль
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'User' | 'Admin')}
                  disabled={busy}
                >
                  <option value="Admin">Администратор</option>
                  <option value="User">Пользователь</option>
                </select>
              </label>
              <button type="submit" disabled={busy}>
                Изменить роль
              </button>
            </form>
          </>
        )}

        {message && <p className={styles.success}>{message}</p>}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <p className={styles.meta}>Ваш ID: {session.userId}</p>
        <button type="button" disabled={busy} onClick={onLogoutEverywhere}>
          Выйти на всех устройствах
        </button>
        <button type="button" disabled={busy} onClick={onClose}>
          Закрыть
        </button>
      </section>
    </div>
  );
}
