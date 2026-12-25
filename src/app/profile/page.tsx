'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../components/auth-provider';
import GizmoSpinner from '../components/gizmo-spinner';
import { changeLanguage } from '../../i18n/client';
import {
  AuthSessionInfo,
  AuthUser,
  changePassword,
  formatFullName,
  getCurrentAuthUser,
  getAuthSessions,
  getAuthUsers,
  getCachedSettings,
  Language,
  linkCodeforces,
  logoutSession,
  saveSettings,
  subscribeToSettings,
  suggestedHandle,
  Theme,
  unlinkCodeforces,
  updateEmail,
  updateUserRole,
} from '../services/auth';
import { syncProgress } from '../services/problems';
import { applyTheme, readTheme } from '../services/ui-settings';
import {
  authLimits,
  handlePattern,
  passwordPattern,
} from '../constants/auth-limits';
import { toast } from '../components/toast';
import { dlReportUrl } from '../constants/dl';
import styles from './page.module.css';

const themes: { value: Theme; label: string }[] = [
  { value: 'system', label: 'interface.themeSystem' },
  { value: 'light', label: 'interface.themeLight' },
  { value: 'dark', label: 'interface.themeDark' },
];

const languages: { value: Language; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

type SectionId =
  'info' | 'interface' | 'accounts' | 'password' | 'sessions' | 'roles';

function describeUserAgent(value: string | null, unknown: string) {
  if (!value) return unknown;
  const browser = /Edg\//.test(value)
    ? 'Edge'
    : /OPR\//.test(value)
      ? 'Opera'
      : /YaBrowser\//.test(value)
        ? 'Yandex Browser'
        : /Firefox\//.test(value)
          ? 'Firefox'
          : /Chrome\//.test(value)
            ? 'Chrome'
            : /Safari\//.test(value)
              ? 'Safari'
              : null;
  const os = /Windows/.test(value)
    ? 'Windows'
    : /Android/.test(value)
      ? 'Android'
      : /iPhone|iPad/.test(value)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(value)
          ? 'macOS'
          : /Linux/.test(value)
            ? 'Linux'
            : null;
  if (!browser && !os) return value.slice(0, 80);
  return [browser, os].filter(Boolean).join(', ');
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      toast.success(await action());
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export default function ProfilePage() {
  const auth = useAuth();
  const { t, i18n } = useTranslation('account');
  const [active, setActive] = useState<SectionId>('info');

  const sections: { id: SectionId; label: string }[] = [
    { id: 'info', label: t('sections.info') },
    { id: 'interface', label: t('sections.interface') },
    ...(auth.authenticated
      ? [
          { id: 'accounts' as const, label: t('sections.accounts') },
          { id: 'password' as const, label: t('sections.password') },
          { id: 'sessions' as const, label: t('sections.sessions') },
        ]
      : []),
    ...(auth.isAdmin
      ? [{ id: 'roles' as const, label: t('sections.roles') }]
      : []),
  ];
  const sectionKey = sections.map((section) => section.id).join(',');

  useEffect(() => {
    const ids = sectionKey.split(',');
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id as SectionId);
      },
      { rootMargin: '-160px 0px -55% 0px' },
    );
    ids.forEach((id) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [sectionKey, auth.loading]);

  if (auth.loading) return <GizmoSpinner />;

  const scrollTo = (id: SectionId) => {
    setActive(id);
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className={styles.page}>
      <nav className={styles.nav} aria-label={t('sections.label')}>
        <div className={styles.navTitle}>{t('profile')}</div>
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            className={styles.navItem}
            aria-current={active === section.id ? 'true' : undefined}
            onClick={() => scrollTo(section.id)}
          >
            {section.label}
          </button>
        ))}
      </nav>

      <div className={styles.content}>
        <InfoSection />
        <InterfaceSection
          language={i18n.language === 'en' ? 'en' : 'ru'}
          authenticated={auth.authenticated}
        />
        {auth.authenticated && (
          <>
            <AccountsSection key={`accounts-${auth.userId}`} />
            <PasswordSection />
            <SessionsSection key={`sessions-${auth.userId}`} />
          </>
        )}
        {auth.isAdmin && <RolesSection key={`roles-${auth.userId}`} />}
      </div>
    </main>
  );
}

function InfoSection() {
  const auth = useAuth();
  const { t } = useTranslation('account');
  const [me, setMe] = useState<AuthUser | null>(null);

  useEffect(() => {
    if (!auth.userId) return;
    let active = true;
    getCurrentAuthUser()
      .then((user) => {
        if (active) setMe(user);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.userId]);

  const fullName = me ? formatFullName(me) : '';

  return (
    <section id="info" className={styles.block}>
      <h2>{t('sections.info')}</h2>
      {auth.authenticated ? (
        <dl className={styles.rows}>
          <dt>{t('info.name')}</dt>
          <dd>{fullName || '—'}</dd>
          <dt>{t('info.dlId')}</dt>
          <dd>
            {me?.dlId ? (
              <a
                href={dlReportUrl(me.dlId)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {me.dlId}
              </a>
            ) : (
              t('info.notLinked')
            )}
          </dd>
          <dt>{t('info.email')}</dt>
          <dd className={styles.emailText}>{auth.email ?? '—'}</dd>
          <dt>{t('info.handle')}</dt>
          <dd>{auth.handle ?? t('info.notLinked')}</dd>
        </dl>
      ) : (
        <>
          <p>{t('info.guest')}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={auth.openLogin}
            >
              {t('info.login')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function InterfaceSection({
  language,
  authenticated,
}: {
  language: Language;
  authenticated: boolean;
}) {
  const { t } = useTranslation('account');
  const [theme, setTheme] = useState<Theme>('system');
  const { busy, run } = useAction();

  useEffect(() => {
    const update = () => setTheme(getCachedSettings()?.theme ?? readTheme());
    update();
    return subscribeToSettings(update);
  }, []);

  const save = (nextLanguage: Language, nextTheme: Theme) =>
    void run(async () => {
      if (nextLanguage !== language) await changeLanguage(nextLanguage);
      applyTheme(nextTheme);
      setTheme(nextTheme);
      if (authenticated) await saveSettings(nextLanguage, nextTheme);
      return t('interface.saved');
    });

  return (
    <section id="interface" className={styles.block}>
      <h2>{t('sections.interface')}</h2>
      <div className={styles.rows}>
        <label htmlFor="profile-language">{t('interface.language')}</label>
        <select
          id="profile-language"
          value={language}
          disabled={busy}
          onChange={(e) => save(e.target.value as Language, theme)}
        >
          {languages.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <label htmlFor="profile-theme">{t('interface.theme')}</label>
        <select
          id="profile-theme"
          value={theme}
          disabled={busy}
          onChange={(e) => save(language, e.target.value as Theme)}
        >
          {themes.map((item) => (
            <option key={item.value} value={item.value}>
              {t(item.label)}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}

function AccountsSection() {
  const auth = useAuth();
  const { t } = useTranslation('account');
  const [handle, setHandle] = useState(
    auth.handle ?? (auth.userId ? suggestedHandle(auth.userId) : null) ?? '',
  );
  const [email, setEmail] = useState(auth.email ?? '');
  const { busy, run } = useAction();

  useEffect(() => {
    if (auth.handle) setHandle(auth.handle);
  }, [auth.handle]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const results: string[] = [];
      const nextHandle = handle.trim();
      const nextEmail = email.trim();
      if (nextHandle !== (auth.handle ?? '')) {
        if (!nextHandle) {
          if (!window.confirm(t('accounts.confirmUnlink'))) return '';
          await unlinkCodeforces();
          results.push(t('accounts.unlinked'));
        } else {
          if (auth.handle && !window.confirm(t('accounts.confirmChange')))
            return '';
          const linked = await linkCodeforces(nextHandle);
          setHandle(linked);
          await syncProgress().catch(() => null);
          results.push(t('accounts.linked', { handle: linked }));
        }
      }
      if (nextEmail && nextEmail !== (auth.email ?? '')) {
        await updateEmail(nextEmail);
        results.push(t('accounts.emailSaved'));
      }
      return results.join(' ') || t('accounts.noChanges');
    });
  };

  return (
    <section id="accounts" className={styles.block}>
      <h2>{t('sections.accounts')}</h2>
      {!auth.handle && <p className={styles.notice}>{t('accounts.notice')}</p>}
      <form onSubmit={submit}>
        <div className={styles.rows}>
          <label htmlFor="profile-handle">{t('accounts.handle')}</label>
          <input
            id="profile-handle"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            minLength={authLimits.minHandleLength}
            maxLength={authLimits.maxHandleLength}
            pattern={handlePattern}
            title={t('accounts.handleHint')}
            autoComplete="nickname"
            disabled={busy}
          />
          <label htmlFor="profile-email">{t('accounts.email')}</label>
          <input
            id="profile-email"
            className={styles.emailInput}
            size={40}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={authLimits.maxEmailLength}
            title={t('accounts.emailHint', { max: authLimits.maxEmailLength })}
            autoComplete="email"
            disabled={busy}
          />
        </div>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? t('accounts.saving') : t('accounts.save')}
          </button>
        </div>
      </form>
    </section>
  );
}

function PasswordSection() {
  const { t } = useTranslation('account');
  const passwordHint = t('password.hint', {
    min: authLimits.minPasswordLength,
    max: authLimits.maxPasswordLength,
  });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const { busy, run } = useAction();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (newPassword !== repeat) throw new Error(t('password.mismatch'));
      await changePassword(currentPassword || null, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setRepeat('');
      return t('password.changed');
    });
  };

  return (
    <section id="password" className={styles.block}>
      <h2>{t('sections.password')}</h2>
      <form onSubmit={submit}>
        <div className={styles.rows}>
          <label htmlFor="profile-current-password">
            {t('password.current')}
          </label>
          <input
            id="profile-current-password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            maxLength={authLimits.maxPasswordLength}
            autoComplete="current-password"
            placeholder={t('password.currentPlaceholder')}
            disabled={busy}
          />
          <label htmlFor="profile-new-password">{t('password.new')}</label>
          <input
            id="profile-new-password"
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
          <label htmlFor="profile-repeat-password">
            {t('password.repeat')}
          </label>
          <input
            id="profile-repeat-password"
            type="password"
            required
            maxLength={authLimits.maxPasswordLength}
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            autoComplete="new-password"
            disabled={busy}
          />
        </div>
        <p className={styles.hint}>{passwordHint}</p>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {t('password.change')}
          </button>
        </div>
      </form>
    </section>
  );
}

function SessionsSection() {
  const auth = useAuth();
  const { t, i18n } = useTranslation('account');
  const [sessions, setSessions] = useState<AuthSessionInfo[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setSessions(await getAuthSessions());
    } catch (err) {
      setLoadError((err as Error).message);
      toast.error((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const endOne = (session: AuthSessionInfo) => {
    if (session.current) {
      void auth.logout();
      return;
    }
    void run(async () => {
      await logoutSession(session.sessionId);
      await load();
      return t('sessions.ended');
    });
  };

  return (
    <section id="sessions" className={styles.block}>
      <h2>{t('sections.sessions')}</h2>
      {sessions === null && !loadError && <p>{t('sessions.loading')}</p>}
      {sessions && sessions.length > 0 && (
        <ul className={styles.sessions}>
          {sessions.map((session) => (
            <li key={session.sessionId} className={styles.session}>
              <div>
                <div className={styles.sessionTitle}>
                  {describeUserAgent(
                    session.userAgent,
                    t('sessions.unknownDevice'),
                  )}
                  {session.current && (
                    <span className={styles.tag}>{t('sessions.current')}</span>
                  )}
                </div>
                <div className={styles.hint}>
                  {session.ipAddress ? `IP ${session.ipAddress} · ` : ''}
                  {t('sessions.signedIn', {
                    date: new Date(session.createdAt).toLocaleString(
                      i18n.language,
                    ),
                  })}
                </div>
              </div>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => endOne(session)}
              >
                {t('sessions.logout')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          disabled={busy}
          onClick={() => void auth.logout()}
        >
          {t('sessions.logoutHere')}
        </button>
        <button
          type="button"
          className={styles.danger}
          disabled={busy}
          onClick={() => void auth.logoutEverywhere()}
        >
          {t('sessions.logoutAll')}
        </button>
      </div>
    </section>
  );
}

function userName(user: AuthUser) {
  return (
    formatFullName(user) ||
    user.email ||
    (user.dlId ? `DL ${user.dlId}` : user.id)
  );
}

function userContact(user: AuthUser) {
  if (!formatFullName(user)) return user.dlId ? `DL ${user.dlId}` : '';
  return user.email ?? (user.dlId ? `DL ${user.dlId}` : '');
}

function userLabel(user: AuthUser) {
  const contact = userContact(user);
  return contact ? `${userName(user)}, ${contact}` : userName(user);
}

function RolesSection() {
  const auth = useAuth();
  const { t } = useTranslation('account');
  const [users, setUsers] = useState<AuthUser[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [role, setRole] = useState<'User' | 'Admin'>('Admin');
  const { busy, run } = useAction();

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setUsers(await getAuthUsers());
    } catch (err) {
      setUsers([]);
      setLoadFailed(true);
      toast.error((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const others = (users ?? []).filter((user) => user.id !== auth.userId);
  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? others.filter((user) =>
        userLabel(user).toLowerCase().includes(normalizedQuery),
      )
    : others;
  const selected =
    others.find((user) => user.id === selectedId) ??
    (matches.length === 1 ? matches[0] : undefined);

  const pick = (user: AuthUser) => {
    setSelectedId(user.id);
    setQuery(userLabel(user));
    setRole(user.role === 'Admin' ? 'User' : 'Admin');
    setOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) =>
        matches.length ? (index + step + matches.length) % matches.length : 0,
      );
    } else if (event.key === 'Enter' && open && matches[active]) {
      event.preventDefault();
      pick(matches[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) {
      toast.error(t('roles.notFound'));
      return;
    }
    void run(async () => {
      const user = await updateUserRole(selected.id, role);
      await load();
      setQuery('');
      setSelectedId(null);
      return t('roles.changed', {
        user: userLabel(user ?? selected),
        role:
          (user?.role ?? role) === 'Admin'
            ? t('roles.adminLower')
            : t('roles.userLower'),
      });
    });
  };

  return (
    <section id="roles" className={styles.block}>
      <h2>{t('sections.roles')}</h2>
      <form onSubmit={submit}>
        <div className={styles.rows}>
          <label htmlFor="profile-role-user">{t('roles.user')}</label>
          <div className={styles.combo}>
            <input
              id="profile-role-user"
              role="combobox"
              aria-expanded={open}
              aria-controls="profile-role-users"
              aria-autocomplete="list"
              value={query}
              required
              autoComplete="off"
              placeholder={
                users === null ? t('roles.loading') : t('roles.namePlaceholder')
              }
              disabled={busy}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedId(null);
                setActive(0);
                setOpen(true);
              }}
            />
            {open && users !== null && (
              <ul
                id="profile-role-users"
                role="listbox"
                className={styles.comboList}
              >
                {matches.length === 0 ? (
                  <li className={styles.comboEmpty}>
                    {loadFailed ? t('roles.loadFailed') : t('roles.nothing')}
                  </li>
                ) : (
                  matches.map((user, index) => (
                    <li
                      key={user.id}
                      role="option"
                      aria-selected={index === active}
                      className={styles.comboOption}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(user);
                      }}
                      onMouseEnter={() => setActive(index)}
                    >
                      <span>
                        {userName(user)}
                        {user.role === 'Admin' ? t('roles.adminSuffix') : ''}
                      </span>
                      <span className={styles.comboMeta}>
                        {userContact(user)}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
          <label htmlFor="profile-role">{t('roles.role')}</label>
          <select
            id="profile-role"
            value={role}
            disabled={busy}
            onChange={(e) => setRole(e.target.value as 'User' | 'Admin')}
          >
            <option value="Admin">{t('roles.admin')}</option>
            <option value="User">{t('roles.plainUser')}</option>
          </select>
        </div>
        <div className={styles.actions}>
          {loadFailed && (
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => void load()}
            >
              {t('roles.retry')}
            </button>
          )}
          <button type="submit" className={styles.primary} disabled={busy}>
            {t('roles.save')}
          </button>
        </div>
      </form>
    </section>
  );
}
