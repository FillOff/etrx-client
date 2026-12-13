'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getCachedSettings,
  getCurrentSession,
  saveFilterPanel,
  subscribeToSession,
  subscribeToSettings,
  Theme,
} from './auth';

export type FilterPanelPage =
  'problems' | 'ladder' | 'protocol' | 'contests' | 'results';

const themeKey = 'etrx.ui.theme.v1';
const panelsKey = 'etrx.ui.filterPanels.v1';

export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(themeKey);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme) {
  try {
    if (theme === 'system') localStorage.removeItem(themeKey);
    else localStorage.setItem(themeKey, theme);
  } catch {}
  if (typeof document === 'undefined') return;
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

function readLocalPanels(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(panelsKey) ?? '[]');
    return Array.isArray(value)
      ? value.filter((item) => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeLocalPanels(value: string[]) {
  try {
    localStorage.setItem(panelsKey, JSON.stringify(value));
  } catch {}
}

function currentPanels(): string[] {
  return getCachedSettings()?.collapsedFilterPanels ?? readLocalPanels();
}

export function useFilterPanelCollapsed(page: FilterPanelPage) {
  const [collapsed, setCollapsedState] = useState(false);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const update = () => setCollapsedState(currentPanels().includes(page));
    update();
    const unsubscribeSettings = subscribeToSettings(update);
    const unsubscribeSession = subscribeToSession(update);
    return () => {
      unsubscribeSettings();
      unsubscribeSession();
    };
  }, [page]);

  const setCollapsed = useCallback(
    (value: boolean) => {
      setAnimated(true);
      setCollapsedState(value);
      const next = new Set(currentPanels());
      if (value) next.add(page);
      else next.delete(page);
      writeLocalPanels([...next]);
      if (getCurrentSession().userId)
        void saveFilterPanel(page, value).catch(() => {});
    },
    [page],
  );

  const shellClassName = [
    'filterSidebarShell',
    collapsed ? 'filterSidebarShellCollapsed' : '',
    animated ? '' : 'filterSidebarShellStatic',
  ]
    .filter(Boolean)
    .join(' ');

  return [collapsed, setCollapsed, shellClassName] as const;
}
