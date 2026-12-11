'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import { useQueryState } from '@/hooks/useQueryState';
import { loadResults, UserDivisionMatrix, UserTypeMatrix, TaskDetail, TagTaskDetail } from '@/app/services/results';
import styles from './results.module.css';

type View = 'matrix' | 'types' | 'tasks' | 'tags' | 'tagTasks';
type SortDirection = 'asc' | 'desc';

function dateDefaults() {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return {
    fyear: 2, fmonth: 1, fday: 1,
    tyear: now.getUTCFullYear(), tmonth: now.getUTCMonth() + 1, tday: now.getUTCDate(),
    division: 'ALL',
  };
}
function inputDate(params: URLSearchParams, prefix: string) {
  return `${params.get(`${prefix}year`)?.padStart(4, '0')}-${params.get(`${prefix}month`)?.padStart(2, '0')}-${params.get(`${prefix}day`)?.padStart(2, '0')}`;
}
function ResultsClientPage() {
  const { t, i18n } = useTranslation();
  const defaults = useMemo(() => dateDefaults(), []);
  const { searchParams, setQueryParams } = useQueryState(defaults);
  useEffect(() => {
    const savedFromYear = searchParams.get('fyear');
    if (savedFromYear !== null && Number(savedFromYear) < 2) {
      setQueryParams({ fyear: 2, fmonth: 1, fday: 1 });
    }
  }, [searchParams, setQueryParams]);
  const [matrix, setMatrix] = useState<UserDivisionMatrix[]>([]);
  const [typeRows, setTypeRows] = useState<UserTypeMatrix[]>([]);
  const [tasks, setTasks] = useState<TaskDetail[]>([]);
  const [tagLevels, setTagLevels] = useState<{division: string; difficulty: number}[]>([]);
  const [tagRatings, setTagRatings] = useState<number[]>([]);
  const [tagDifficulties, setTagDifficulties] = useState<number[]>([]);
  const [availableTags, setAvailableTags] = useState<{name: string; priority: number}[]>([]);
  const [tagGroups, setTagGroups] = useState<string[][]>([]);
  const [tagDivision, setTagDivision] = useState('');
  const [tagRating, setTagRating] = useState('');
  const [tagDifficulty, setTagDifficulty] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagRows, setTagRows] = useState<{handle: string; name: string; rating: number; tag: string; count: number}[]>([]);
  const [tagTasks, setTagTasks] = useState<TagTaskDetail[]>([]);
  const [selectedTag, setSelectedTag] = useState('');
  const [view, setView] = useState<View>('matrix');
  const [selectedDivision, setSelectedDivision] = useState('ALL');
  const [selectedType, setSelectedType] = useState('CONTESTANT');
  const [selectedUser, setSelectedUser] = useState<{handle: string; name: string} | null>(null);
  const [sortKey, setSortKey] = useState('all');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [selectedTypeColumn, setSelectedTypeColumn] = useState<keyof UserTypeMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [detailError, setDetailError] = useState<Error | null>(null);
  const [tasksError, setTasksError] = useState<Error | null>(null);
  const [tagError, setTagError] = useState<Error | null>(null);
  const [tagTasksError, setTagTasksError] = useState<Error | null>(null);
  const [tagLoading, setTagLoading] = useState(false);
  const [tagTasksLoading, setTagTasksLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  // API result facts may carry tag names in the database's original order.
  // Match them to Ladder columns using the priority order returned by Ladder.
  const tagRowCounts = useMemo(() => {
    const priority = new Map(availableTags.map((tag, index) => [tag.name, index]));
    const counts = new Map<string, number>();
    for (const row of tagRows) {
      const canonicalTag = row.tag
        .split(' + ')
        .map((tag) => tag.trim())
        .sort((a, b) => (priority.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (priority.get(b) ?? Number.MAX_SAFE_INTEGER))
        .join(' + ');
      counts.set(`${row.handle}\u0000${canonicalTag}`, row.count);
    }
    return counts;
  }, [tagRows, availableTags]);

  useEffect(() => {
    const key = searchParams.get('sortKey');
    const direction = searchParams.get('sortDirection');
    if (key) setSortKey(key);
    if (direction === 'asc' || direction === 'desc') setSortDirection(direction);
  }, [searchParams]);

  const period = new URLSearchParams();
  for (const key of ['fyear','fmonth','fday','tyear','tmonth','tday'] as const) {
    const value = searchParams.get(key);
    // Старые ссылки могли содержать fyear=0 или fyear=1.
    // Эти годы не поддерживаются API, поэтому используем 0002.
    if (key === 'fyear' && value !== null && Number(value) < 2) {
      period.set(key, '2');
    } else {
      period.set(key, value ?? String(defaults[key]));
    }
  }
  const contestId = searchParams.get('contestid');
  if (contestId) period.set('contestId', contestId);
  const periodQuery = period.toString();
  const protocolQuery = new URLSearchParams(periodQuery.toLowerCase());
  protocolQuery.set('sortKey', view === 'matrix' ? sortKey : 'all');
  protocolQuery.set('sortDirection', view === 'matrix' ? sortDirection : 'desc');
  const fromDate = inputDate(period, 'f');
  const toDate = inputDate(period, 't');
  const invalidPeriod = fromDate > toDate;
  const divisionLabel = selectedDivision === 'ALL' ? t('results:matrix.all') : t('results:matrix.division', { number: selectedDivision.replace('Div', '') });

  useEffect(() => {
    const controller = new AbortController();
    setMatrix([]); setError(null);
    if (invalidPeriod) {
      setError(new Error(t('results:invalidPeriod')));
      setLoading(false);
      return () => controller.abort();
    }
    setLoading(true);
    void loadResults<UserDivisionMatrix>('results-matrix', periodQuery, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setMatrix(data); })
      .catch((err: Error) => { if (!controller.signal.aborted) setError(err); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [periodQuery, invalidPeriod, revision, t]);

  useEffect(() => {
    if (view !== 'types') return;
    const controller = new AbortController();
    setTypeRows([]); setDetailError(null); setDetailLoading(true);
    void loadResults<UserTypeMatrix>('results-by-type',
      `${periodQuery}&${new URLSearchParams({ division: selectedDivision })}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTypeRows(data); })
      .catch((err: Error) => { if (!controller.signal.aborted) setDetailError(err); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [periodQuery, selectedDivision, view, revision]);

  useEffect(() => {
    if (view !== 'tasks' || !selectedUser) return;
    const controller = new AbortController();
    setTasks([]); setTasksError(null); setTasksLoading(true);
    const params = new URLSearchParams(periodQuery);
    params.set('division', selectedDivision);
    params.set('participantType', selectedType);
    void loadResults<TaskDetail>(`results-tasks/${encodeURIComponent(selectedUser.handle)}`,
      params.toString(), controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTasks(data); })
      .catch((err: Error) => { if (!controller.signal.aborted) setTasksError(err); })
      .finally(() => { if (!controller.signal.aborted) setTasksLoading(false); });
    return () => controller.abort();
  }, [periodQuery, selectedDivision, selectedType, selectedUser, view, revision]);

  const ladderApi = `${process.env.NEXT_PUBLIC_API_URL}/api/ladder`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${ladderApi}/levels`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) setTagLevels(data); })
      .catch(() => { if (!controller.signal.aborted) setTagLevels([]); });
    return () => controller.abort();
  }, [ladderApi]);

  useEffect(() => {
    if (!tagDivision) { setTagRatings([]); setTagDifficulties([]); setAvailableTags([]); return; }
    const controller = new AbortController();
    fetch(`${ladderApi}/ratings?${new URLSearchParams({ division: tagDivision })}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) setTagRatings(data); })
      .catch(() => { if (!controller.signal.aborted) setTagRatings([]); });
    return () => controller.abort();
  }, [ladderApi, tagDivision]);

  useEffect(() => {
    if (!tagDivision) { setTagDifficulties([]); return; }
    const query = new URLSearchParams({ division: tagDivision });
    if (tagRating) query.set('rating', tagRating);
    const controller = new AbortController();
    fetch(`${ladderApi}/difficulties?${query}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) setTagDifficulties(data); })
      .catch(() => { if (!controller.signal.aborted) setTagDifficulties([]); });
    return () => controller.abort();
  }, [ladderApi, tagDivision, tagRating]);

  useEffect(() => {
    if (!tagDivision) { setAvailableTags([]); return; }
    const query = new URLSearchParams({ division: tagDivision, groupLimit: '1', includeProblems: 'false' });
    if (tagRating) query.set('rating', tagRating);
    if (tagDifficulty) query.set('difficulty', tagDifficulty);
    const controller = new AbortController();
    fetch(`${ladderApi}?${query}`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) setAvailableTags(data.availableTags ?? []); })
      .catch(() => { if (!controller.signal.aborted) setAvailableTags([]); });
    return () => controller.abort();
  }, [ladderApi, tagDivision, tagRating, tagDifficulty]);

  useEffect(() => {
    if (!tagDivision || selectedTags.length === 0) {
      setTagGroups([]);
      return;
    }

    const controller = new AbortController();
    const loadGroups = async () => {
      const groups: string[][] = [];
      let offset = 0;
      let total = Number.POSITIVE_INFINITY;
      while (offset < total && !controller.signal.aborted) {
        const query = new URLSearchParams({
          division: tagDivision,
          groupOffset: String(offset),
          groupLimit: '100',
          includeProblems: 'false',
        });
        if (tagRating) query.set('rating', tagRating);
        if (tagDifficulty) query.set('difficulty', tagDifficulty);
        selectedTags.forEach((tag) => query.append('tags', tag));
        const response = await fetch(`${ladderApi}?${query}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        groups.push(...(data.groups ?? []).map((group: {tags: string[]}) => group.tags));
        total = data.totalGroups ?? groups.length;
        offset += data.groups?.length ?? 0;
        if (!data.groups?.length) break;
      }
      if (!controller.signal.aborted) setTagGroups(groups);
    };
    void loadGroups().catch(() => {
      if (!controller.signal.aborted) setTagGroups([]);
    });
    return () => controller.abort();
  }, [ladderApi, tagDivision, tagRating, tagDifficulty, selectedTags.join('|')]);

  useEffect(() => {
    if (view !== 'tags' || selectedTags.length === 0 || !tagDivision) { setTagRows([]); setTagLoading(false); return; }
    const query = new URLSearchParams(periodQuery);
    query.set('division', tagDivision);
    if (tagRating) query.set('rating', tagRating);
    if (tagDifficulty) query.set('difficulty', tagDifficulty);
    selectedTags.forEach((tag) => query.append('tags', tag));
    const controller = new AbortController();
    setTagError(null); setTagLoading(true);
    void loadResults<{handle: string; name: string; rating: number; tag: string; count: number}>(
      'results-by-tags', query.toString(), controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTagRows(data); })
      .catch((err: Error) => { if (!controller.signal.aborted) setTagError(err); })
      .finally(() => { if (!controller.signal.aborted) setTagLoading(false); });
    return () => controller.abort();
  }, [view, periodQuery, tagDivision, tagRating, tagDifficulty, selectedTags.join('|'), revision]);

  useEffect(() => {
    if (view !== 'tagTasks' || !selectedUser || !selectedTag) { setTagTasksLoading(false); return; }
    const query = new URLSearchParams(periodQuery);
    query.set('division', tagDivision);
    if (tagRating) query.set('rating', tagRating);
    if (tagDifficulty) query.set('difficulty', tagDifficulty);
    const controller = new AbortController();
    setTagTasks([]); setTagTasksError(null); setTagTasksLoading(true);
    void loadResults<TagTaskDetail>(`results-tag-tasks/${encodeURIComponent(selectedUser.handle)}/${encodeURIComponent(selectedTag)}`,
      query.toString(), controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTagTasks(data); })
      .catch((err: Error) => { if (!controller.signal.aborted) setTagTasksError(err); })
      .finally(() => { if (!controller.signal.aborted) setTagTasksLoading(false); });
    return () => controller.abort();
  }, [view, selectedUser, selectedTag, periodQuery, tagDivision, tagRating, tagDifficulty, revision]);

  function applyPreset(preset: 'today' | 'yesterday' | 'week' | 'month' | 'year') {
    const today = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const start = new Date(end);
    if (preset === 'yesterday') start.setUTCDate(start.getUTCDate() - 1);
    if (preset === 'week') start.setUTCDate(start.getUTCDate() - 6);
    if (preset === 'month') start.setUTCDate(start.getUTCDate() - 29);
    if (preset === 'year') { start.setUTCMonth(0, 1); }
    if (preset === 'today') { /* start and end are today */ }
    if (preset === 'yesterday') end.setUTCDate(end.getUTCDate() - 1);
    const dateParts = (date: Date) => ({
      year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(),
    });
    const from = dateParts(start);
    const to = dateParts(end);
    setQueryParams({
      fyear: from.year, fmonth: from.month, fday: from.day,
      tyear: to.year, tmonth: to.month, tday: to.day,
    });
  }
  function changeDate(prefix: 'f' | 't', value: string) {
    if (!value) return;
    const [year, month, day] = value.split('-').map(Number);
    setQueryParams({ [`${prefix}year`]: year, [`${prefix}month`]: month, [`${prefix}day`]: day });
  }

  function toggleSort(key: string) {
    const nextDirection = sortKey === key
      ? (sortDirection === 'asc' ? 'desc' : 'asc')
      : (key === 'name' ? 'asc' : 'desc');
    setSortKey(key);
    setSortDirection(nextDirection);
    setQueryParams({ sortKey: key, sortDirection: nextDirection });
  }
  function sorted<T extends object>(rows: T[]) {
    return [...rows].sort((left, right) => {
      const a = left as Record<string, unknown>;
      const b = right as Record<string, unknown>;
      const av = a[sortKey]; const bv = b[sortKey];
      const compare = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av ?? '').localeCompare(String(bv ?? ''), i18n.language, { sensitivity: 'base' });
      return sortDirection === 'asc' ? compare : -compare;
    });
  }
  const nameCell = (handle: string, name: string) => (
    <a href={`https://codeforces.com/profile/${encodeURIComponent(handle)}`}
      target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
      {name || handle}
    </a>
  );
  const matrixFields: { key: keyof UserDivisionMatrix; label: string; value: string }[] = [
    { key: 'div1', label: t('results:matrix.division', { number: 1 }), value: 'Div1' },
    { key: 'div2', label: t('results:matrix.division', { number: 2 }), value: 'Div2' },
    { key: 'div3', label: t('results:matrix.division', { number: 3 }), value: 'Div3' },
    { key: 'div4', label: t('results:matrix.division', { number: 4 }), value: 'Div4' },
    { key: 'all', label: t('results:matrix.all'), value: 'ALL' },
  ];
  const typeFields: { key: keyof UserTypeMatrix; label: string; value: string }[] = [
    { key: 'contestant', label: t('results:types.contestant'), value: 'CONTESTANT' },
    { key: 'virtual', label: t('results:types.virtual'), value: 'VIRTUAL' },
    { key: 'outOfCompetition', label: t('results:types.outOfCompetition'), value: 'OUT_OF_COMPETITION' },
    { key: 'practice', label: t('results:types.practice'), value: 'PRACTICE' },
  ];

  const matrixForDisplay = matrix.map((row) => ({
    ...row,
    all: row.div1 + row.div2 + row.div3 + row.div4,
  }));

  const sortButton = (key: string, label: string, onLabel?: () => void) => (
    <span className={styles.headerControls}>
      {onLabel ? <button type="button" onClick={onLabel}>{label}</button> : label}
      <button type="button" className={styles.sortButton} onClick={() => toggleSort(key)}
        aria-label={t('results:sort.aria', { label })} title={t('results:sort.title')}>
        {sortKey === key ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}
      </button>
    </span>
  );

  return (
    <main className={styles.page}>
      <h1 className="my-5 text-center text-3xl font-bold">{t('results:title')}</h1>
      <div className={styles.filters}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => applyPreset('today')}>{t('results:presets.today')}</button>
          <button type="button" onClick={() => applyPreset('yesterday')}>{t('results:presets.yesterday')}</button>
          <button type="button" onClick={() => applyPreset('week')}>{t('results:presets.week')}</button>
          <button type="button" onClick={() => applyPreset('month')}>{t('results:presets.month')}</button>
          <button type="button" onClick={() => applyPreset('year')}>{t('results:presets.year')}</button>
        </div>
        <label>{t('results:filters.fromDate')} <input type="date" value={fromDate} onChange={(e) => changeDate('f', e.target.value)} /></label>
        <label>{t('results:filters.toDate')} <input type="date" value={toDate} onChange={(e) => changeDate('t', e.target.value)} /></label>
        <label>{t('results:filters.contest')} <input type="number" min="1" step="1" value={contestId ?? ''} placeholder={t('results:filters.all')}
          onChange={(e) => setQueryParams({ contestid: e.target.value || null })} /></label>
        <button type="button" className={styles.refresh} onClick={() => setRevision((v) => v + 1)}>{t('results:filters.refresh')}</button>
        <Link href={`/protocol?${protocolQuery.toString()}`} className="underline">{t('results:filters.protocol')}</Link>
      </div>

      <div className={styles.viewTabs} role="tablist" aria-label={t('results:views.label')}>
        <button type="button" role="tab" aria-selected={['matrix', 'types', 'tasks'].includes(view)}
          className={['matrix', 'types', 'tasks'].includes(view) ? styles.activeTab : ''}
          onClick={() => setView('matrix')}>{t('results:views.divisions')}</button>
        <button type="button" role="tab" aria-selected={['tags', 'tagTasks'].includes(view)}
          className={['tags', 'tagTasks'].includes(view) ? styles.activeTab : ''}
          onClick={() => setView('tags')}>{t('results:views.tags')}</button>
      </div>

      {(view === 'types' || view === 'tasks') && <button type="button" className={styles.back}
        onClick={() => {
          if (view === 'tasks') {
            setView('types');
            setSortKey(selectedTypeColumn ?? 'total');
          } else {
            setView('matrix');
            setSortKey('all');
          }
          setSortDirection('desc');
        }}>
        ← {view === 'tasks' ? t('results:navigation.backToTypes') : t('results:navigation.backToDivisions')}
      </button>}

      {view === 'matrix' && <>
        <h2 className="mb-2 mt-6 text-xl font-bold">{t('results:matrix.title')}</h2>
        <p className="mb-3 text-sm">{t('results:matrix.hint')}</p>
        <div className={styles.scroll} aria-busy={loading}>
          {loading ? <GizmoSpinner /> : error ? <p role="alert" className="py-6 text-red-500">{error.message}</p> : (
            <table className={styles.summary}>
              <thead><tr>
                <th scope="col">{sortButton('name', t('results:matrix.name'))}</th>
                {matrixFields.map((field) => <th scope="col" key={field.value}>
                  {sortButton(field.key, field.label, () => {
                    setSelectedDivision(field.value); setSelectedTypeColumn(null); setView('types'); setSortKey('total'); setSortDirection('desc');
                  })}
                </th>)}
              </tr></thead>
              <tbody>
                {sorted(matrixForDisplay).map((row) => <tr key={row.handle}>
                  <th scope="row">{nameCell(row.handle, row.name)}</th>
                  {matrixFields.map((field) => <td key={field.value}>{row[field.key]}</td>)}
                </tr>)}
                {matrix.length === 0 && <tr><td colSpan={6}>{t('results:empty')}</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </>}

      {view === 'types' && <>
        <h2 className="mb-2 mt-6 text-xl font-bold">{t('results:types.title', { division: divisionLabel })}</h2>
        <p className="mb-3 text-sm">{t('results:types.hint')}</p>
        <div className={styles.scroll} aria-busy={detailLoading}>
          {detailLoading ? <GizmoSpinner /> : detailError ? <p role="alert" className="text-red-500">{detailError.message}</p> : (
            <table className={styles.summary}>
              <thead><tr>
                <th scope="col">{sortButton('name', t('results:matrix.name'))}</th>
                {(selectedTypeColumn
                  ? typeFields.filter((field) => field.key === selectedTypeColumn)
                  : typeFields
                ).map((field) => <th scope="col" key={field.key}>
                  {sortButton(field.key, field.label, () => {
                    setSelectedTypeColumn(field.key);
                    setSortKey(field.key);
                    setSortDirection('desc');
                  })}
                </th>)}
              </tr></thead>
              <tbody>
                {sorted(typeRows
                  .filter((row) => !selectedTypeColumn || Number(row[selectedTypeColumn] ?? 0) > 0)
                ).map((row) => <tr key={row.handle}>
                  <th scope="row">{nameCell(row.handle, row.name)}</th>
                  {(selectedTypeColumn
                    ? typeFields.filter((field) => field.key === selectedTypeColumn)
                    : typeFields
                  ).map((field) => <td key={field.key}>
                    <button type="button" className={styles.cellLink}
                      disabled={row[field.key] === 0}
                      onClick={() => {
                        setSelectedUser({ handle: row.handle, name: row.name });
                        setSelectedType(field.value);
                        setView('tasks'); setSortKey('contestId'); setSortDirection('asc'); setQueryParams({ sortKey: 'contestId', sortDirection: 'asc' });
                      }}>{row[field.key]}</button>
                  </td>)}
                </tr>)}
                {typeRows.length === 0 && <tr><td colSpan={5}>{t('results:empty')}</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </>}

      {view === 'tasks' && selectedUser && <>
        <h2 className="mb-2 mt-6 text-xl font-bold">{t('results:tasks.title', { name: selectedUser.name || selectedUser.handle })}</h2>
        <p className="mb-3 text-sm">{t('results:tasks.hint')}</p>
        <div className={styles.scroll} aria-busy={tasksLoading}>
          {tasksLoading ? <GizmoSpinner /> : tasksError ? <p role="alert" className="text-red-500">{tasksError.message}</p> : (
            <table className={styles.summary}>
              <thead><tr>
                <th scope="col">{sortButton('index', t('results:tasks.problem'))}</th>
                <th scope="col">{sortButton('contestId', t('results:tasks.contest'))}</th>
                <th scope="col">{sortButton('problemRating', t('results:tasks.rating'))}</th>
              </tr></thead>
              <tbody>
                {sorted(tasks).map((task) => <tr key={`${task.contestId}-${task.index}`}>
                  <th scope="row"><a className="text-blue-600 underline" target="_blank" rel="noopener noreferrer"
                    href={`https://codeforces.com/contest/${task.contestId}/problem/${encodeURIComponent(task.index)}`}>
                    {task.index}{' — '}{task.problemName || 'Название задачи не передано API'}
                  </a></th>
                  <td><a className="text-blue-600 underline" target="_blank" rel="noopener noreferrer"
                    href={`https://codeforces.com/contest/${task.contestId}`}>{task.contestId}</a></td>
                  <td>{task.problemRating && task.problemRating > 0 ? task.problemRating : '—'}</td>
                </tr>)}
                {tasks.length === 0 && <tr><td colSpan={3}>{t('results:tasks.empty')}</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </>}

      {view === 'tags' && <>
        <h2 className="mb-2 mt-6 text-xl font-bold">{t('results:tagMatrix.title')}</h2>
        <p className="mb-3 text-sm">{t('results:tagMatrix.hint')}</p>
        <fieldset className={styles.tagFilters}>
          <label>{t('problem:tableHeaders.division')}
            <select value={tagDivision} onChange={(e) => { setTagDivision(e.target.value); setTagRating(''); setTagDifficulty(''); setSelectedTags([]); }}>
              <option value="">{t('ladder:choose')}</option>
              {[...new Set(tagLevels.map((level) => level.division))].map((division) => <option key={division} value={division}>{division}</option>)}
            </select>
          </label>
          <label>{t('problem:tableHeaders.rating')}
            <select value={tagRating} disabled={!tagDivision} onChange={(e) => { setTagRating(e.target.value); setTagDifficulty(''); setSelectedTags([]); }}>
              <option value="">{t('ladder:anyRating')}</option>
              {tagRatings.map((rating) => <option key={rating} value={rating}>{rating || t('ladder:noRating')}</option>)}
            </select>
          </label>
          <label>{t('problem:tableHeaders.difficulty')}
            <select value={tagDifficulty} disabled={!tagDivision} onChange={(e) => { setTagDifficulty(e.target.value); setSelectedTags([]); }}>
              <option value="">{t('ladder:anyDifficulty')}</option>
              {tagDifficulties.map((difficulty) => <option key={difficulty} value={difficulty}>{difficulty}</option>)}
            </select>
          </label>
        </fieldset>
        {tagDivision && <fieldset className={styles.tagPicker}>
          <legend>{t('problem:filters.tags')}</legend>
          {availableTags.length === 0 ? <span>{t('results:tagMatrix.noTags')}</span> : availableTags.map((tag) => (
            <label key={tag.name}>
              <input type="checkbox" checked={selectedTags.includes(tag.name)} onChange={() => setSelectedTags((current) =>
                current.includes(tag.name) ? current.filter((value) => value !== tag.name) : [...current, tag.name])} />
              {tag.name} ({tag.priority})
            </label>
          ))}
        </fieldset>}
        {!tagDivision && <p className="mt-4">{t('ladder:selectLevel')}</p>}
        {tagDivision && selectedTags.length === 0 && <p className="mt-4">{t('results:tagMatrix.selectTags')}</p>}
        {tagError && <p role="alert" className="text-red-500">{tagError.message}</p>}
        {tagLoading && <GizmoSpinner />}
        {tagDivision && selectedTags.length > 0 && !tagLoading && <div className={styles.scroll}>
          <table className={styles.summary}>
            <thead><tr>
              <th scope="col">{t('results:matrix.name')}</th>
              {tagGroups.map((group, index) => {
                const groupKey = group.join(' + ');
                return <th scope="col" key={groupKey} title={groupKey}>
                  <span className={styles.tagNumber} title={groupKey}>{index + 1}</span>
                </th>;
              })}
            </tr></thead>
            <tbody>
              {[...new Map(tagRows.map((row) => [row.handle, {handle: row.handle, name: row.name}])).values()]
                .sort((a, b) => a.name.localeCompare(b.name, i18n.language, {sensitivity: 'base'}))
                .map((user) => <tr key={user.handle}>
                  <th scope="row">{nameCell(user.handle, user.name)}</th>
                  {tagGroups.map((group) => {
                    const groupKey = group.join(' + ');
                    const count = tagRowCounts.get(`${user.handle}\u0000${groupKey}`) ?? 0;
                    return <td key={groupKey}><button type="button" className={styles.cellLink} disabled={count === 0}
                      title={groupKey} onClick={() => { setSelectedUser(user); setSelectedTag(groupKey); setView('tagTasks'); }}>
                      {count}
                    </button></td>;
                  })}
                </tr>)}
              {tagRows.length === 0 && <tr><td colSpan={tagGroups.length + 1}>{t('results:empty')}</td></tr>}
            </tbody>
          </table>
        </div>}
      </>}

      {view === 'tagTasks' && selectedUser && <>
        <button type="button" className={styles.back} onClick={() => setView('tags')}>← {t('results:tagMatrix.back')}</button>
        <h2 className="mb-2 mt-6 text-xl font-bold">{t('results:tagMatrix.tasksTitle', {name: selectedUser.name || selectedUser.handle, tag: selectedTag})}</h2>
        <div className={styles.scroll} aria-busy={tagTasksLoading}>
          {tagTasksLoading ? <GizmoSpinner /> : tagTasksError ? <p role="alert" className="text-red-500">{tagTasksError.message}</p> : (
            <table className={styles.summary}>
              <thead><tr><th>{t('results:tasks.problem')}</th><th>{t('results:tasks.contest')}</th><th>{t('results:tasks.rating')}</th></tr></thead>
              <tbody>
                {tagTasks.map((task) => <tr key={`${task.contestId}-${task.index}`}>
                  <th scope="row"><a className="text-blue-600 underline" target="_blank" rel="noopener noreferrer"
                    href={`https://codeforces.com/contest/${task.contestId}/problem/${encodeURIComponent(task.index)}`}>
                    {task.index}{' — '}{task.problemName || task.index}
                  </a></th>
                  <td><a className="text-blue-600 underline" target="_blank" rel="noopener noreferrer" href={`https://codeforces.com/contest/${task.contestId}`}>{task.contestId}</a></td>
                  <td>{task.problemRating && task.problemRating > 0 ? task.problemRating : '—'}</td>
                </tr>)}
                {tagTasks.length === 0 && !tagTasksError && !tagTasksLoading && <tr><td colSpan={3}>{t('results:tasks.empty')}</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </>}
    </main>
  );
}
export default function ResultsPage() {
  return <Suspense fallback={<GizmoSpinner />}><ResultsClientPage /></Suspense>;
}
