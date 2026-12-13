'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './toast.module.css';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
  leaving: boolean;
}

const durations: Record<ToastKind, number> = {
  success: 4000,
  info: 4000,
  error: 7000,
};
const leaveDuration = 250;
const emptyItems: ToastItem[] = [];

let items: ToastItem[] = emptyItems;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: ToastItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function dismiss(id: number) {
  if (!items.some((item) => item.id === id && !item.leaving)) return;
  emit(
    items.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
  );
  window.setTimeout(
    () => emit(items.filter((item) => item.id !== id)),
    leaveDuration,
  );
}

function push(
  kind: ToastKind,
  message: string | null | undefined,
  action?: ToastAction,
) {
  const text = message?.trim();
  if (!text || typeof window === 'undefined') return;
  if (items.some((item) => item.message === text && !item.leaving)) return;
  const id = nextId++;
  emit([
    ...items.slice(-4),
    { id, kind, message: text, action, leaving: false },
  ]);
  window.setTimeout(() => dismiss(id), durations[kind]);
}

type ToastMessage = string | null | undefined;

export const toast = {
  success: (message: ToastMessage, action?: ToastAction) =>
    push('success', message, action),
  error: (message: ToastMessage, action?: ToastAction) =>
    push('error', message, action),
  info: (message: ToastMessage, action?: ToastAction) =>
    push('info', message, action),
};

export function useErrorToast(
  trigger: unknown,
  options?: { message?: string; action?: ToastAction },
) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  useEffect(() => {
    if (!trigger) return;
    const current = optionsRef.current;
    const message =
      current?.message ??
      (trigger instanceof Error
        ? trigger.message
        : typeof trigger === 'string'
          ? trigger
          : '');
    toast.error(
      message,
      current?.action && {
        label: current.action.label,
        onClick: () => optionsRef.current?.action?.onClick(),
      },
    );
  }, [trigger]);
}

export function Toaster() {
  const { t } = useTranslation('common');
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => emptyItems,
  );

  return (
    <div className={styles.viewport}>
      {list.map((item) => (
        <div
          key={item.id}
          role={item.kind === 'error' ? 'alert' : 'status'}
          className={`${styles.toast} ${styles[item.kind]} ${item.leaving ? styles.leaving : ''}`}
        >
          <span className={styles.message}>{item.message}</span>
          {item.action && (
            <button
              type="button"
              className={styles.action}
              onClick={() => {
                item.action?.onClick();
                dismiss(item.id);
              }}
            >
              {item.action.label}
            </button>
          )}
          <button
            type="button"
            className={styles.close}
            aria-label={t('common:close')}
            onClick={() => dismiss(item.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
