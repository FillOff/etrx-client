import { getApiErrorMessage } from './api-errors';
import { tr } from '@/libs/tr';

export interface Session {
  authenticated: boolean;
  userId: string | null;
  email: string | null;
  handle: string | null;
  role: string | null;
  isAdmin: boolean;
}

export interface AuthUser {
  id: string;
  username: string | null;
  email: string | null;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
}

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  refreshExpiresAt: number;
}

interface JwtPayload {
  sub?: string;
  email?: string;
  role?: string | string[];
  exp?: number;
}

export type Language = 'ru' | 'en';
export type Theme = 'light' | 'dark' | 'system';

export interface UserSettings {
  language: Language;
  theme: Theme;
  accounts: { source: string; handle: string }[];
  collapsedFilterPanels?: string[];
}

export const guest: Session = {
  authenticated: false,
  userId: null,
  email: null,
  handle: null,
  role: null,
  isAdmin: false,
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? '';
const tokensKey = `etrx.auth.v2:${apiUrl}`;
const handleKey = (userId: string) =>
  `etrx.settings.handle.v1:${apiUrl}:${userId.toLowerCase()}`;
const legacyHandleKey = (userId: string) =>
  `etrx.auth.handle.v1:${apiUrl}:${userId.toLowerCase()}`;
const usernameKey = (userId: string) =>
  `etrx.auth.username.v1:${apiUrl}:${userId.toLowerCase()}`;
const codeforcesSource = 'CODEFORCES';
const tokenRefreshBufferMilliseconds = 15 * 1000;

let tokens: StoredTokens | null = null;
let confirmedHandle: { userId: string; handle: string | null } | null = null;
let sessionVersion = 0;
let refreshing: Promise<Session | null> | null = null;
let currentSession: Session = guest;
const sessionListeners = new Set<(session: Session) => void>();

export function subscribeToSession(listener: (session: Session) => void) {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getCurrentSession() {
  return currentSession;
}

function publishSession(value: Session) {
  const accountChanged =
    currentSession.authenticated !== value.authenticated ||
    currentSession.userId !== value.userId;
  if (accountChanged) sessionVersion++;
  const changed =
    accountChanged ||
    currentSession.isAdmin !== value.isAdmin ||
    currentSession.handle !== value.handle ||
    currentSession.email !== value.email;
  currentSession = value;
  if (changed) sessionListeners.forEach((listener) => listener(value));
  return value;
}

function decodeJwt(token: string): JwtPayload | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key) || null;
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {}
}

export function suggestedHandle(userId: string) {
  return readLocal(handleKey(userId)) ?? readLocal(legacyHandleKey(userId));
}

function sessionFromToken(accessToken: string): Session {
  const payload = decodeJwt(accessToken);
  if (!payload?.sub) return guest;
  const roles = Array.isArray(payload.role)
    ? payload.role
    : payload.role
      ? [payload.role]
      : [];
  const role = roles[0] ?? null;
  const handle =
    confirmedHandle?.userId === payload.sub ? confirmedHandle.handle : null;
  return {
    authenticated: true,
    userId: payload.sub,
    email: payload.email ?? null,
    handle: handle || null,
    role,
    isAdmin: roles.some((value) => value.toLowerCase() === 'admin'),
  };
}

function readStoredTokens(): StoredTokens | null {
  try {
    const raw = localStorage.getItem(tokensKey);
    if (!raw) return null;
    const value = JSON.parse(raw) as StoredTokens;
    if (
      typeof value?.accessToken !== 'string' ||
      typeof value?.refreshToken !== 'string'
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

function writeStoredTokens(value: StoredTokens | null) {
  try {
    if (value) localStorage.setItem(tokensKey, JSON.stringify(value));
    else localStorage.removeItem(tokensKey);
  } catch {}
}

function rememberTokens(value: AuthTokens): Session {
  const accessExpiresAt = Date.parse(value.accessTokenExpiresAt);
  const refreshExpiresAt = Date.parse(value.refreshTokenExpiresAt);
  if (
    !value?.accessToken ||
    !value?.refreshToken ||
    !Number.isFinite(accessExpiresAt)
  )
    throw new Error(
      tr(
        'Сервер вернул некорректный токен входа.',
        'The server returned an invalid sign-in token.',
      ),
    );
  tokens = {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    accessExpiresAt,
    refreshExpiresAt: Number.isFinite(refreshExpiresAt)
      ? refreshExpiresAt
      : Number.MAX_SAFE_INTEGER,
  };
  writeStoredTokens(tokens);
  return publishSession(sessionFromToken(tokens.accessToken));
}

function forgetTokens() {
  tokens = null;
  writeStoredTokens(null);
  publishSession(guest);
}

function accessTokenIsFresh(value: StoredTokens | null) {
  return (
    !!value &&
    value.accessExpiresAt > Date.now() + tokenRefreshBufferMilliseconds
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== tokensKey) return;
    const stored = readStoredTokens();
    if (!stored) {
      if (tokens) {
        tokens = null;
        publishSession(guest);
      }
      return;
    }
    tokens = stored;
    publishSession(sessionFromToken(stored.accessToken));
  });
}

async function withAuthLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks)
    return navigator.locks.request('etrx-auth', operation);
  return operation();
}

function send(path: string, init: RequestInit = {}, token?: string | null) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${apiUrl}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
}

async function responseError(response: Response) {
  const data = await response.json().catch(() => null);
  const fallback =
    response.status === 429
      ? tr(
          'Слишком много попыток. Подождите и повторите.',
          'Too many attempts. Please wait and try again.',
        )
      : response.status === 401
        ? tr('Требуется вход.', 'Sign-in is required.')
        : response.status === 403
          ? tr('Недостаточно прав.', 'Insufficient permissions.')
          : tr(
              `Ошибка запроса: ${response.status}`,
              `Request failed: ${response.status}`,
            );
  return new Error(translateAuthMessage(getApiErrorMessage(data, fallback)));
}

const authMessages: Record<string, string> = {
  'Invalid email or password.': 'Неверный email или пароль.',
  'User with this email already exists.':
    'Пользователь с таким email уже существует.',
  'External session is invalid or expired.':
    'Сессия DL недействительна или истекла. Войдите в DL заново.',
  'External auth service is unavailable.': 'Сервис DL недоступен.',
  'DL cookie login is not configured.':
    'Вход через DL не настроен на сервере (DlApi__SessionCookieName).',
  'Email is required.': 'Укажите email.',
  'Invalid email format.': 'Неверный формат email.',
  'Password is required.': 'Укажите пароль.',
  'Password must contain at least one uppercase letter.':
    'Пароль должен содержать заглавную латинскую букву.',
  'Password must contain at least one lowercase letter.':
    'Пароль должен содержать строчную латинскую букву.',
  'Password must contain at least one digit.': 'Пароль должен содержать цифру.',
  "Handle may contain only latin letters, digits, '_', '-' and '.'":
    'Хэндл может содержать только латинские буквы, цифры, «_», «-» и «.».',
  'CODEFORCES account is not linked.': 'Хэндл Codeforces не привязан.',
};

function translateAuthMessage(message: string) {
  if (tr('ru', 'en') === 'en') return message;
  return message
    .split(/(?<=\.)\s+/)
    .map((part) => authMessages[part] ?? part)
    .join(' ');
}

async function refreshSession(): Promise<Session | null> {
  if (refreshing) return refreshing;
  const version = sessionVersion;
  const usedRefreshToken =
    tokens?.refreshToken ?? readStoredTokens()?.refreshToken;
  const pending = withAuthLock(async () => {
    if (version !== sessionVersion) return null;
    const stored = readStoredTokens();
    if (!stored) {
      if (tokens) forgetTokens();
      return null;
    }
    if (
      stored.refreshToken !== usedRefreshToken &&
      accessTokenIsFresh(stored)
    ) {
      tokens = stored;
      return publishSession(sessionFromToken(stored.accessToken));
    }
    if (stored.refreshExpiresAt <= Date.now()) {
      forgetTokens();
      return null;
    }
    const response = await send('/api/auth/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: stored.refreshToken }),
    });
    if (version !== sessionVersion) return null;
    if (response.status === 401 || response.status === 400) {
      forgetTokens();
      return null;
    }
    if (!response.ok) throw await responseError(response);
    return rememberTokens(await response.json());
  });
  refreshing = pending;
  try {
    return await pending;
  } finally {
    if (refreshing === pending) refreshing = null;
  }
}

async function sendWithSession(path: string, init: RequestInit) {
  const version = sessionVersion;
  if (tokens && !accessTokenIsFresh(tokens)) await refreshSession();
  if (version !== sessionVersion)
    throw new Error(
      tr(
        'Аккаунт изменился. Повторите запрос.',
        'The account changed. Please retry.',
      ),
    );
  const usedToken = tokens?.accessToken ?? null;
  const response = await send(path, init, usedToken);
  if (version !== sessionVersion)
    throw new Error(
      tr(
        'Аккаунт изменился. Повторите запрос.',
        'The account changed. Please retry.',
      ),
    );
  if (response.status !== 401 || !usedToken) return response;
  if (usedToken === tokens?.accessToken && !(await refreshSession()))
    return response;
  if (version !== sessionVersion)
    throw new Error(
      tr(
        'Аккаунт изменился. Повторите запрос.',
        'The account changed. Please retry.',
      ),
    );
  if (!tokens) return response;
  const retry = await send(path, init, tokens.accessToken);
  if (version !== sessionVersion)
    throw new Error(
      tr(
        'Аккаунт изменился. Повторите запрос.',
        'The account changed. Please retry.',
      ),
    );
  return retry;
}

const handleBoundPaths = [
  '/api/problems/progress',
  '/api/problems/preferences',
  '/api/ladder/preferences',
];

export async function apiFetch(path: string, init: RequestInit = {}) {
  const response = await sendWithSession(path, init);
  if (
    response.status === 403 &&
    handleBoundPaths.some((prefix) => path.startsWith(prefix))
  )
    void loadSettings().catch(() => {});
  return response;
}

export async function getSession(): Promise<Session> {
  if (accessTokenIsFresh(tokens))
    return publishSession(sessionFromToken(tokens!.accessToken));
  const stored = readStoredTokens();
  if (!stored) {
    tokens = null;
    return publishSession(guest);
  }
  tokens = stored;
  if (accessTokenIsFresh(stored))
    return publishSession(sessionFromToken(stored.accessToken));
  return (await refreshSession()) ?? guest;
}

async function issueTokens(path: string, payload: unknown): Promise<Session> {
  if (refreshing) await refreshing.catch(() => null);
  sessionVersion++;
  return withAuthLock(async () => {
    const response = await send(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw await responseError(response);
    return rememberTokens(await response.json());
  });
}

export function login(email: string, password: string) {
  return issueTokens('/api/auth/sessions', { email, password });
}

export function register(email: string, password: string) {
  return issueTokens('/api/auth/users', { email, password });
}

export function loginWithDl(sessionId: string) {
  return issueTokens('/api/auth/sessions/dl', { sessionId });
}

export async function loginWithDlCookie(): Promise<Session | null> {
  if (refreshing) await refreshing.catch(() => null);
  sessionVersion++;
  return withAuthLock(async () => {
    const response = await send('/api/auth/sessions/dl/cookie', {
      method: 'POST',
    });
    if (response.status === 401) return null;
    if (!response.ok) throw await responseError(response);
    return rememberTokens(await response.json());
  });
}

async function endSession(path: string) {
  if (refreshing) await refreshing.catch(() => null);
  const response = tokens ? await apiFetch(path, { method: 'DELETE' }) : null;
  sessionVersion++;
  forgetTokens();
  if (response && !response.ok && response.status !== 401)
    throw await responseError(response);
}

export function logout() {
  return endSession('/api/auth/sessions/current');
}

export function logoutEverywhere() {
  return endSession('/api/auth/sessions');
}

async function authJson<T>(
  path: string,
  method: string,
  payload: unknown,
): Promise<T | null> {
  const response = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await responseError(response);
  return response.status === 204 ? null : ((await response.json()) as T);
}

let settings: UserSettings | null = null;
let settingsOwner: string | null = null;
let loadingSettings: Promise<UserSettings | null> | null = null;

export function getCachedSettings() {
  return settingsOwner === currentSession.userId ? settings : null;
}

function applyHandle(userId: string, handle: string | null) {
  confirmedHandle = { userId, handle };
  if (handle) writeLocal(handleKey(userId), handle);
  if (currentSession.userId === userId)
    publishSession({ ...currentSession, handle });
}

const settingsListeners = new Set<() => void>();

export function subscribeToSettings(listener: () => void) {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

function rememberSettings(userId: string, value: UserSettings) {
  settings = value;
  settingsOwner = userId;
  settingsListeners.forEach((listener) => listener());
  const account = value.accounts?.find(
    (item) => item.source?.toUpperCase() === codeforcesSource,
  );
  applyHandle(userId, account?.handle ?? null);
  return value;
}

export function loadSettings(): Promise<UserSettings | null> {
  if (loadingSettings) return loadingSettings;
  const userId = currentSession.userId;
  if (!userId) return Promise.resolve(null);
  const pending = (async () => {
    const response = await apiFetch('/api/settings');
    if (!response.ok) throw await responseError(response);
    const value = (await response.json()) as UserSettings;
    return currentSession.userId === userId
      ? rememberSettings(userId, value)
      : null;
  })();
  loadingSettings = pending;
  return pending.finally(() => {
    if (loadingSettings === pending) loadingSettings = null;
  });
}

export async function saveSettings(language: Language, theme?: Theme) {
  const userId = currentSession.userId;
  if (!userId) return null;
  const value = await authJson<UserSettings>('/api/settings', 'PUT', {
    language,
    theme: theme ?? getCachedSettings()?.theme ?? 'system',
  });
  return value && currentSession.userId === userId
    ? rememberSettings(userId, value)
    : value;
}

export async function saveFilterPanel(page: string, collapsed: boolean) {
  const userId = currentSession.userId;
  if (!userId) return null;
  const value = await authJson<UserSettings>(
    `/api/settings/filter-panels/${encodeURIComponent(page)}`,
    'PUT',
    { collapsed },
  );
  return value && currentSession.userId === userId
    ? rememberSettings(userId, value)
    : value;
}

export async function linkCodeforces(handle: string) {
  const userId = currentSession.userId;
  if (!userId) throw new Error(tr('Требуется вход.', 'Sign-in is required.'));
  const account = await authJson<{ source: string; handle: string }>(
    '/api/settings/accounts/codeforces',
    'PUT',
    { handle: handle.trim() },
  );
  const linked = account?.handle ?? handle.trim();
  if (settings && settingsOwner === userId)
    settings = {
      ...settings,
      accounts: [
        ...settings.accounts.filter(
          (item) => item.source?.toUpperCase() !== codeforcesSource,
        ),
        { source: codeforcesSource, handle: linked },
      ],
    };
  applyHandle(userId, linked);
  return linked;
}

export async function unlinkCodeforces() {
  const userId = currentSession.userId;
  if (!userId) throw new Error(tr('Требуется вход.', 'Sign-in is required.'));
  const response = await apiFetch('/api/settings/accounts/codeforces', {
    method: 'DELETE',
  });
  if (!response.ok && response.status !== 404)
    throw await responseError(response);
  if (settings && settingsOwner === userId)
    settings = {
      ...settings,
      accounts: settings.accounts.filter(
        (item) => item.source?.toUpperCase() !== codeforcesSource,
      ),
    };
  applyHandle(userId, null);
}

export async function updateEmail(email: string | null) {
  const userId = currentSession.userId;
  if (!userId) throw new Error(tr('Требуется вход.', 'Sign-in is required.'));
  const user = await authJson<AuthUser>('/api/auth/users', 'PUT', {
    username: readLocal(usernameKey(userId)),
    email: email?.trim() || null,
  });
  if (user?.id) writeLocal(usernameKey(user.id), user.username);
  if (tokens) await refreshSession().catch(() => null);
  return user;
}

export async function changePassword(
  currentPassword: string | null,
  newPassword: string,
) {
  await authJson('/api/auth/users/password', 'PUT', {
    currentPassword: currentPassword || null,
    newPassword,
  });
}

export async function updateUserRole(userId: string, role: 'User' | 'Admin') {
  return authJson<AuthUser>(
    `/api/auth/users/${encodeURIComponent(userId)}/role`,
    'PUT',
    { role },
  );
}

export interface AuthSessionInfo {
  sessionId: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

async function authGet<T>(path: string): Promise<T> {
  const response = await apiFetch(path);
  if (!response.ok) throw await responseError(response);
  return (await response.json()) as T;
}

export function getAuthSessions() {
  return authGet<AuthSessionInfo[]>('/api/auth/sessions');
}

export async function logoutSession(sessionId: string) {
  const response = await apiFetch(
    `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' },
  );
  if (!response.ok && response.status !== 404)
    throw await responseError(response);
}

export function getAuthUsers() {
  return authGet<AuthUser[]>('/api/auth/users');
}
