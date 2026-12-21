'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { usePageFilters } from '@/hooks/usePageFilters';
import { useFilterPanelCollapsed } from '@/app/services/ui-settings';
import { Table } from '@/app/components/Table';
import { Column } from '@/app/models/TableTypes';
import sidebarStyles from '@/app/components/filter-sidebar.module.css';
import {
  loadResults,
  loadResultsObject,
  UserDivisionMatrix,
  UserTypeMatrix,
  TaskDetail,
  TagTaskDetail,
  ResultsStandings,
} from '@/app/services/results';
import styles from './results.module.css';

type View = 'matrix' | 'types' | 'tasks' | 'tags' | 'tagTasks';
type SortDirection = 'asc' | 'desc';

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'year';
const datePresets: DatePreset[] = [
  'today',
  'yesterday',
  'week',
  'month',
  'year',
];
const filterKeys = [
  'range',
  'fyear',
  'fmonth',
  'fday',
  'tyear',
  'tmonth',
  'tday',
  'contestid',
  'tagDivision',
  'tagRating',
  'tagDifficulty',
  'tags',
  'sortKey',
  'sortDirection',
] as const;

function moscowToday() {
  const today = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
}
function dateString(date: Date) {
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}
function presetRange(preset: DatePreset) {
  const end = moscowToday();
  const start = new Date(end);
  if (preset === 'yesterday') {
    start.setUTCDate(start.getUTCDate() - 1);
    end.setUTCDate(end.getUTCDate() - 1);
  }
  if (preset === 'week') start.setUTCDate(start.getUTCDate() - 6);
  if (preset === 'month') start.setUTCDate(start.getUTCDate() - 29);
  if (preset === 'year') start.setUTCMonth(0, 1);
  return { from: dateString(start), to: dateString(end) };
}
function pickerDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(2000, 0, 1);
  date.setFullYear(year, month - 1, day);
  return date;
}
function pickerValue(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function dateDefaults() {
  return { from: '0002-01-01', to: dateString(moscowToday()) };
}
function readDate(
  params: URLSearchParams,
  prefix: 'f' | 't',
  fallback: string,
) {
  const year = params.get(`${prefix}year`);
  const month = params.get(`${prefix}month`);
  const day = params.get(`${prefix}day`);
  if (!year || !month || !day) return fallback;
  const value = Math.max(2, Number(year));
  return `${String(value).padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
function dateParams(prefix: 'f' | 't', value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return {
    [`${prefix}year`]: year,
    [`${prefix}month`]: month,
    [`${prefix}day`]: day,
  };
}

function ResultsClientPage() {
  const { t, i18n } = useTranslation();
  const defaults = useMemo(() => dateDefaults(), []);
  const {
    searchParams,
    setQueryParams,
    ready: filtersReady,
  } = usePageFilters('results', filterKeys);
  const [isFiltersCollapsed, setIsFiltersCollapsed, filterShellClassName] =
    useFilterPanelCollapsed('results');
  const rangeParam = searchParams.get('range');
  const range = datePresets.includes(rangeParam as DatePreset)
    ? (rangeParam as DatePreset)
    : null;
  const fromDate = range
    ? presetRange(range).from
    : readDate(searchParams, 'f', defaults.from);
  const toDate = range
    ? presetRange(range).to
    : readDate(searchParams, 't', defaults.to);
  const contestId = searchParams.get('contestid');
  const tagDivision = searchParams.get('tagDivision') ?? '';
  const tagRating = searchParams.get('tagRating') ?? '';
  const tagDifficulty = searchParams.get('tagDifficulty') ?? '';
  const selectedTagsKey = searchParams.getAll('tags').join('\n');
  const selectedTags = useMemo(
    () => (selectedTagsKey ? selectedTagsKey.split('\n') : []),
    [selectedTagsKey],
  );
  const sortKey = searchParams.get('sortKey') || 'all';
  const sortDirectionParam = searchParams.get('sortDirection');
  const sortDirection: SortDirection =
    sortDirectionParam === 'asc' ? 'asc' : 'desc';

  const [draft, setDraft] = useState({
    from: fromDate,
    to: toDate,
    contest: contestId ?? '',
    division: tagDivision,
    rating: tagRating,
    difficulty: tagDifficulty,
    tags: selectedTags,
  });
  useEffect(() => {
    setDraft({
      from: fromDate,
      to: toDate,
      contest: contestId ?? '',
      division: tagDivision,
      rating: tagRating,
      difficulty: tagDifficulty,
      tags: selectedTags,
    });
  }, [
    fromDate,
    toDate,
    contestId,
    tagDivision,
    tagRating,
    tagDifficulty,
    selectedTags,
  ]);

  const [matrix, setMatrix] = useState<UserDivisionMatrix[]>([]);
  const [standings, setStandings] = useState<ResultsStandings>({
    tasks: [],
    rows: [],
  });
  const [typeRows, setTypeRows] = useState<UserTypeMatrix[]>([]);
  const [tasks, setTasks] = useState<TaskDetail[]>([]);
  const [availableTags, setAvailableTags] = useState<
    { name: string; priority: number }[]
  >([]);
  const [tagGroups, setTagGroups] = useState<string[][]>([]);
  const [tagGroupsTotal, setTagGroupsTotal] = useState(0);
  const [tagGroupStart, setTagGroupStart] = useState(0);
  const [tagGroupsRequested, setTagGroupsRequested] = useState(false);
  const [tagGroupsLoading, setTagGroupsLoading] = useState(false);
  const [tagGroupsError, setTagGroupsError] = useState<Error | null>(null);
  const [tagRows, setTagRows] = useState<
    {
      handle: string;
      name: string;
      rating: number;
      tag: string;
      count: number;
    }[]
  >([]);
  const [tagTasks, setTagTasks] = useState<TagTaskDetail[]>([]);
  const [selectedTag, setSelectedTag] = useState('');
  const [view, setView] = useState<View>('matrix');
  const [selectedDivision, setSelectedDivision] = useState('ALL');
  const [selectedType, setSelectedType] = useState('CONTESTANT');
  const [selectedUser, setSelectedUser] = useState<{
    handle: string;
    name: string;
  } | null>(null);
  const [selectedTypeColumn, setSelectedTypeColumn] = useState<
    keyof UserTypeMatrix | null
  >(null);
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
  const tagPriority = useMemo(
    () => new Map(availableTags.map((tag, index) => [tag.name, index])),
    [availableTags],
  );
  const tagRowCounts = useMemo(() => {
    const priority = tagPriority;
    const counts = new Map<string, number>();
    for (const row of tagRows) {
      const canonicalTag = row.tag
        .split(' + ')
        .map((tag) => tag.trim())
        .sort(
          (a, b) =>
            (priority.get(a) ?? Number.MAX_SAFE_INTEGER) -
            (priority.get(b) ?? Number.MAX_SAFE_INTEGER),
        )
        .join(' + ');
      counts.set(`${row.handle}\u0000${canonicalTag}`, row.count);
    }
    return counts;
  }, [tagRows, tagPriority]);

  const period = new URLSearchParams({
    ...Object.fromEntries(
      Object.entries(dateParams('f', fromDate)).map(([key, value]) => [
        key,
        String(value),
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(dateParams('t', toDate)).map(([key, value]) => [
        key,
        String(value),
      ]),
    ),
  });
  if (contestId) period.set('contestId', contestId);
  const periodQuery = period.toString();
  const protocolQuery = new URLSearchParams(periodQuery.toLowerCase());
  const invalidPeriod = fromDate > toDate;
  const divisionLabel =
    selectedDivision === 'ALL'
      ? t('results:matrix.all')
      : t('results:matrix.division', {
          number: selectedDivision.replace('Div', ''),
        });

  useEffect(() => {
    if (!filtersReady || view !== 'matrix') return;
    const controller = new AbortController();
    setStandings({ tasks: [], rows: [] });
    setError(null);
    if (invalidPeriod) {
      setError(new Error(t('results:invalidPeriod')));
      setLoading(false);
      return () => controller.abort();
    }
    setLoading(true);
    void loadResultsObject<ResultsStandings>(
      'results-standings',
      `${periodQuery}&${new URLSearchParams({ division: selectedDivision })}`,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setStandings(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filtersReady, periodQuery, selectedDivision, invalidPeriod, revision, t, view]);

  useEffect(() => {
    if (view !== 'types') return;
    const controller = new AbortController();
    setTypeRows([]);
    setDetailError(null);
    setDetailLoading(true);
    void loadResults<UserTypeMatrix>(
      'results-by-type',
      `${periodQuery}&${new URLSearchParams({ division: selectedDivision })}`,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setTypeRows(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setDetailError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [periodQuery, selectedDivision, view, revision]);

  useEffect(() => {
    if (view !== 'tasks' || !selectedUser) return;
    const controller = new AbortController();
    setTasks([]);
    setTasksError(null);
    setTasksLoading(true);
    const params = new URLSearchParams(periodQuery);
    params.set('division', selectedDivision);
    params.set('participantType', selectedType);
    void loadResults<TaskDetail>(
      `results-tasks/${encodeURIComponent(selectedUser.handle)}`,
      params.toString(),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setTasks(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setTasksError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTasksLoading(false);
      });
    return () => controller.abort();
  }, [
    periodQuery,
    selectedDivision,
    selectedType,
    selectedUser,
    view,
    revision,
  ]);

  const ladderApi = `${process.env.NEXT_PUBLIC_API_URL}/api/ladder`;
  const fetchTagGroupPage = useCallback(
    async (offset: number, append = false) => {
      setTagGroupsLoading(true);
      setTagGroupsError(null);
      try {
        const query = new URLSearchParams({
          groupOffset: String(offset),
          groupLimit: '8',
        });
        const response = await fetch(`${ladderApi}/all-groups?${query}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data: {
          availableTags?: { name: string; priority: number }[];
          groups?: { tags: string[] }[];
          totalGroups?: number;
        } = await response.json();
        const groups = (data.groups ?? []).map((group) => group.tags);
        setAvailableTags(data.availableTags ?? []);
        setTagGroups((current) =>
          append ? [...current, ...groups] : groups,
        );
        setTagGroupsTotal(data.totalGroups ?? 0);
        if (!append) setTagGroupStart(offset);
      } catch (err) {
        setTagGroupsError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setTagGroupsLoading(false);
      }
    },
    [ladderApi],
  );

  useEffect(() => {
    if (
      (view !== 'tags' && view !== 'tagTasks') ||
      tagGroupsRequested
    )
      return;
    setTagGroupsRequested(true);
    void fetchTagGroupPage(0);
  }, [view, tagGroupsRequested, fetchTagGroupPage]);

  useEffect(() => {
    if (view !== 'tags' || tagGroups.length === 0) {
      setTagRows([]);
      setTagLoading(false);
      return;
    }
    const query = new URLSearchParams({ allTime: 'true' });
    const selected = [...new Set(tagGroups.flat())];
    selected.forEach((tag) => query.append('tags', tag));
    const controller = new AbortController();
    setTagError(null);
    setTagLoading(true);
    void loadResults<{
      handle: string;
      name: string;
      rating: number;
      tag: string;
      count: number;
    }>('results-by-tags', query.toString(), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setTagRows(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setTagError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTagLoading(false);
      });
    return () => controller.abort();
  }, [
    view,
    tagGroups,
    revision,
  ]);

  useEffect(() => {
    if (view !== 'tagTasks' || !selectedUser || !selectedTag) {
      setTagTasksLoading(false);
      return;
    }
    const query = new URLSearchParams({ allTime: 'true' });
    const controller = new AbortController();
    setTagTasks([]);
    setTagTasksError(null);
    setTagTasksLoading(true);
    void loadResults<TagTaskDetail>(
      `results-tag-tasks/${encodeURIComponent(selectedUser.handle)}/${encodeURIComponent(selectedTag)}`,
      query.toString(),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setTagTasks(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setTagTasksError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTagTasksLoading(false);
      });
    return () => controller.abort();
  }, [
    view,
    selectedUser,
    selectedTag,
    revision,
  ]);

  function commitDraftFilters() {
    const preset = datePresets.find((value) => {
      const dates = presetRange(value);
      return dates.from === draft.from && dates.to === draft.to;
    });
    const next = {
      range: preset ?? null,
      ...(preset
        ? {
            fyear: null,
            fmonth: null,
            fday: null,
            tyear: null,
            tmonth: null,
            tday: null,
          }
        : { ...dateParams('f', draft.from), ...dateParams('t', draft.to) }),
      contestid: draft.contest || null,
      tagDivision: draft.division || null,
      tagRating: draft.rating || null,
      tagDifficulty: draft.difficulty || null,
      tags: draft.tags.length > 0 ? draft.tags : null,
    };
    const same = (key: string, value: string | number | null | string[]) => {
      if (key === 'tags') {
        const current = searchParams.getAll('tags');
        const target = Array.isArray(value) ? value : [];
        return current.length === target.length && current.every((item, i) => item === target[i]);
      }
      return (searchParams.get(key) ?? null) === (value === null ? null : String(value));
    };
    if (!Object.entries(next).every(([key, value]) => same(key, value as string | number | null | string[]))) {
      setQueryParams(next);
    }
  }

  useEffect(() => {
    if (!filtersReady) return;
    const timeout = window.setTimeout(commitDraftFilters, 300);
    return () => window.clearTimeout(timeout);
  }, [filtersReady, draft, searchParams, setQueryParams]);

  function resetFilters() {
    setQueryParams({
      range: null,
      fyear: null,
      fmonth: null,
      fday: null,
      tyear: null,
      tmonth: null,
      tday: null,
      contestid: null,
      tagDivision: null,
      tagRating: null,
      tagDifficulty: null,
      tags: null,
    });
  }
  function setSort(key: string, direction: SortDirection) {
    setQueryParams({ sortKey: key, sortDirection: direction });
  }

  function toggleSort(key: string) {
    const nextDirection =
      sortKey === key
        ? sortDirection === 'asc'
          ? 'desc'
          : 'asc'
        : key === 'name'
          ? 'asc'
          : 'desc';
    setSort(key, nextDirection);
  }
  function sorted<T extends object>(rows: T[]) {
    return [...rows].sort((left, right) => {
      const a = left as Record<string, unknown>;
      const b = right as Record<string, unknown>;
      const av = a[sortKey];
      const bv = b[sortKey];
      const compare =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''), i18n.language, {
              sensitivity: 'base',
            });
      return sortDirection === 'asc' ? compare : -compare;
    });
  }
  const nameCell = (handle: string, name: string) => (
    <a
      href={`https://codeforces.com/profile/${encodeURIComponent(handle)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.plainLink}
    >
      {name || handle}
    </a>
  );
  const matrixFields: {
    key: keyof UserDivisionMatrix;
    label: string;
    value: string;
  }[] = [
    {
      key: 'div1',
      label: t('results:matrix.division', { number: 1 }),
      value: 'Div1',
    },
    {
      key: 'div2',
      label: t('results:matrix.division', { number: 2 }),
      value: 'Div2',
    },
    {
      key: 'div3',
      label: t('results:matrix.division', { number: 3 }),
      value: 'Div3',
    },
    {
      key: 'div4',
      label: t('results:matrix.division', { number: 4 }),
      value: 'Div4',
    },
    { key: 'all', label: t('results:matrix.all'), value: 'ALL' },
  ];
  const typeFields: {
    key: keyof UserTypeMatrix;
    label: string;
    value: string;
  }[] = [
    {
      key: 'contestant',
      label: t('results:types.contestant'),
      value: 'CONTESTANT',
    },
    { key: 'virtual', label: t('results:types.virtual'), value: 'VIRTUAL' },
    {
      key: 'outOfCompetition',
      label: t('results:types.outOfCompetition'),
      value: 'OUT_OF_COMPETITION',
    },
    { key: 'practice', label: t('results:types.practice'), value: 'PRACTICE' },
  ];

  const matrixForDisplay = matrix.map((row) => ({
    ...row,
    all: row.div1 + row.div2 + row.div3 + row.div4,
  }));

  const typeColumns = selectedTypeColumn
    ? typeFields.filter((field) => field.key === selectedTypeColumn)
    : typeFields;
  const tableSort = {
    sortField: sortKey as never,
    sortOrder: sortDirection,
    onSortChange: (key: string | number | symbol) => toggleSort(String(key)),
  };
  const openTypes = (division: string) => {
    setSelectedDivision(division);
    setSelectedTypeColumn(null);
    setView('types');
    setSort('total', 'desc');
  };
  const problemCell = (
    task: { contestId: number; index: string; problemName?: string | null },
    fallback: string,
  ) => (
    <a
      className={styles.plainLink}
      target="_blank"
      rel="noopener noreferrer"
      href={`https://codeforces.com/contest/${task.contestId}/problem/${encodeURIComponent(task.index)}`}
    >
      {task.index}
      {' — '}
      {task.problemName || fallback}
    </a>
  );
  const contestCell = (contest: number) => (
    <a
      className={styles.plainLink}
      target="_blank"
      rel="noopener noreferrer"
      href={`https://codeforces.com/contest/${contest}`}
    >
      {contest}
    </a>
  );
  const ratingCell = (rating?: number | null) =>
    rating && rating > 0 ? rating : '—';

  type MatrixRow = UserDivisionMatrix & { id: string; all: number };
  const matrixColumns: Column<MatrixRow>[] = [
    {
      key: 'name',
      header: t('results:matrix.name'),
      accessor: 'name',
      render: (row) => nameCell(row.handle, row.name),
    },
    ...matrixFields.map((field) => ({
      key: field.value,
      header: field.label,
      accessor: field.key as keyof MatrixRow,
      onHeaderClick: () => openTypes(field.value),
      headerHint: t('results:matrix.hint'),
    })),
  ];
  type TypeRow = UserTypeMatrix & { id: string };
  const typeTableColumns: Column<TypeRow>[] = [
    {
      key: 'name',
      header: t('results:matrix.name'),
      accessor: 'name',
      render: (row) => nameCell(row.handle, row.name),
    },
    ...typeColumns.map((field) => ({
      key: field.key,
      header: field.label,
      accessor: field.key as keyof TypeRow,
      render: (row: TypeRow) => (
        <button
          type="button"
          className={styles.cellLink}
          disabled={row[field.key] === 0}
          onClick={() => {
            setSelectedUser({ handle: row.handle, name: row.name });
            setSelectedType(field.value);
            setView('tasks');
            setSort('contestId', 'asc');
          }}
        >
          {row[field.key]}
        </button>
      ),
    })),
  ];
  type TaskRow = TaskDetail & { id: string };
  const taskColumns: Column<TaskRow>[] = [
    {
      key: 'index',
      header: t('results:tasks.problem'),
      accessor: 'index',
      render: (task) => problemCell(task, t('results:tasks.noName')),
    },
    {
      key: 'contestId',
      header: t('results:tasks.contest'),
      accessor: 'contestId',
      render: (task) => contestCell(task.contestId),
    },
    {
      key: 'problemRating',
      header: t('results:tasks.rating'),
      accessor: 'problemRating',
      render: (task) => ratingCell(task.problemRating),
    },
  ];
  type TagUserRow = { id: string; handle: string; name: string };
  const visibleTagGroups = new Set(tagGroups.map((group) => group.join(' + ')));
  const tagUsers: TagUserRow[] = [
    ...new Map(
      tagRows
        .filter((row) => {
          const canonicalTag = row.tag
            .split(' + ')
            .map((tag) => tag.trim())
            .sort(
              (a, b) =>
                (tagPriority.get(a) ?? Number.MAX_SAFE_INTEGER) -
                (tagPriority.get(b) ?? Number.MAX_SAFE_INTEGER),
            )
            .join(' + ');
          return visibleTagGroups.has(canonicalTag);
        })
        .map((row) => [
          row.handle,
          { id: row.handle, handle: row.handle, name: row.name },
        ]),
    ).values(),
  ].sort((a, b) =>
    a.name.localeCompare(b.name, i18n.language, { sensitivity: 'base' }),
  );
  const tagColumns: Column<TagUserRow>[] = [
    {
      key: 'name',
      header: t('results:matrix.name'),
      accessor: 'name',
      isSortable: false,
      render: (user) => nameCell(user.handle, user.name),
    },
    ...tagGroups.map((group, index) => {
      const groupKey = group.join(' + ');
      return {
        key: groupKey,
        header: (
          <span className={styles.tagNumber} title={groupKey}>
          {tagGroupStart + index + 1}
          </span>
        ),
        accessor: 'id' as const,
        isSortable: false,
        headerHint: groupKey,
        render: (user: TagUserRow) => {
          const count =
            tagRowCounts.get(`${user.handle}\u0000${groupKey}`) ?? 0;
          return (
            <button
              type="button"
              className={styles.cellLink}
              disabled={count === 0}
              title={groupKey}
              onClick={() => {
                setSelectedUser(user);
                setSelectedTag(groupKey);
                setView('tagTasks');
              }}
            >
              {count}
            </button>
          );
        },
      };
    }),
  ];
  type TagTaskRow = TagTaskDetail & { id: string };
  const tagTaskColumns: Column<TagTaskRow>[] = [
    {
      key: 'index',
      header: t('results:tasks.problem'),
      accessor: 'index',
      isSortable: false,
      render: (task) => problemCell(task, task.index),
    },
    {
      key: 'contestId',
      header: t('results:tasks.contest'),
      accessor: 'contestId',
      isSortable: false,
      render: (task) => contestCell(task.contestId),
    },
    {
      key: 'problemRating',
      header: t('results:tasks.rating'),
      accessor: 'problemRating',
      isSortable: false,
      render: (task) => ratingCell(task.problemRating),
    },
  ];

  const tagView = view === 'tags' || view === 'tagTasks';

  return (
    <div className="flex flex-col md:flex-row gap-8 items-start mt-6">
      {!tagView && <div className={filterShellClassName}>
        <aside className={sidebarStyles.sidebar}>
          <div className={sidebarStyles.scrollArea}>
            <div className={sidebarStyles.section}>
              <div className={sidebarStyles.title}>
                {t('protocol:filtersTitle')}
              </div>
              <div className={sidebarStyles.toggleList}>
                {datePresets.map((preset) => {
                  const dates = presetRange(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={sidebarStyles.toggleBtn}
                      aria-pressed={
                        dates.from === draft.from && dates.to === draft.to
                      }
                      onClick={() =>
                        setDraft((current) => ({ ...current, ...dates }))
                      }
                    >
                      {t(`results:presets.${preset}`)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="results-from" className={sidebarStyles.title}>
                {t('results:filters.fromDate')}
              </label>
              <DatePicker
                id="results-from"
                selected={pickerDate(draft.from)}
                onChange={(date: Date | null) =>
                  date &&
                  setDraft((current) => ({
                    ...current,
                    from: pickerValue(date),
                  }))
                }
                dateFormat="dd.MM.yyyy"
                wrapperClassName="w-full"
                className={sidebarStyles.inputText}
              />
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="results-to" className={sidebarStyles.title}>
                {t('results:filters.toDate')}
              </label>
              <DatePicker
                id="results-to"
                selected={pickerDate(draft.to)}
                onChange={(date: Date | null) =>
                  date &&
                  setDraft((current) => ({
                    ...current,
                    to: pickerValue(date),
                  }))
                }
                dateFormat="dd.MM.yyyy"
                wrapperClassName="w-full"
                className={sidebarStyles.inputText}
              />
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="results-contest" className={sidebarStyles.title}>
                {t('results:filters.contest')}
              </label>
              <input
                id="results-contest"
                type="number"
                min="1"
                step="1"
                className={sidebarStyles.inputText}
                value={draft.contest}
                placeholder={t('results:filters.all')}
                onChange={(e) =>
                  setDraft((current) => ({
                    ...current,
                    contest: e.target.value,
                  }))
                }
              />
            </div>
          </div>
          <div className={sidebarStyles.applyWrapper}>
            <button
              type="button"
              className={sidebarStyles.resetBtn}
              onClick={resetFilters}
            >
              {t('problem:filters.reset')}
            </button>
          </div>
        </aside>
        <button
          type="button"
          className="filterSidebarToggle"
          aria-label={
            isFiltersCollapsed
              ? t('common:showFilters')
              : t('common:hideFilters')
          }
          aria-expanded={!isFiltersCollapsed}
          onClick={() => setIsFiltersCollapsed(!isFiltersCollapsed)}
        >
          <span aria-hidden="true">{isFiltersCollapsed ? '›' : '‹'}</span>
        </button>
      </div>}

      <main className={`${styles.page} flex-1 w-full min-w-0`}>
        <h1 className="mb-6 text-center text-3xl font-bold">
          {t('results:title')}
        </h1>
        <div className={styles.actions}>
          <button
            type="button"
            className="actionButton"
            onClick={() => setRevision((v) => v + 1)}
          >
            {t('results:filters.refresh')}
          </button>
          <Link
            href={`/protocol?${protocolQuery.toString()}`}
            className="actionButton"
            hidden={tagView}
          >
            {t('results:filters.protocol')}
          </Link>
        </div>

        <div
          className={styles.viewTabs}
          role="tablist"
          aria-label={t('results:views.label')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={!tagView}
            className={!tagView ? styles.activeTab : ''}
            onClick={() => {
              setView('matrix');
              setSort('all', 'desc');
            }}
          >
            {t('results:views.divisions')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tagView}
            className={tagView ? styles.activeTab : ''}
            onClick={() => setView('tags')}
          >
            {t('results:views.tags')}
          </button>
          <span
            aria-hidden="true"
            className={styles.tabIndicator}
            style={{ transform: `translateX(${tagView ? 100 : 0}%)` }}
          />
        </div>

        <div key={view} className={styles.tabPanel}>
          {view === 'matrix' && (
            <>
              <div className={styles.divisionTabs} role="group" aria-label={t('results:views.divisions')}>
                {[
                  { value: 'ALL', label: t('results:matrix.all') },
                  { value: 'Div1', label: t('results:matrix.division', { number: 1 }) },
                  { value: 'Div2', label: t('results:matrix.division', { number: 2 }) },
                  { value: 'Div3', label: t('results:matrix.division', { number: 3 }) },
                  { value: 'Div4', label: t('results:matrix.division', { number: 4 }) },
                  { value: 'NONE', label: t('results:matrix.noDivision') },
                ].map((division) => (
                  <button
                    key={division.value}
                    type="button"
                    aria-pressed={selectedDivision === division.value}
                    className={selectedDivision === division.value ? styles.activeDivisionTab : ''}
                    onClick={() => setSelectedDivision(division.value)}
                  >
                    {division.label}
                  </button>
                ))}
              </div>
              <h2 className="mb-2 mt-6 text-xl font-bold">
                {t('results:matrix.title')}
              </h2>
              <p className="mb-3 text-sm">{t('results:matrix.hint')}</p>
              {loading ? (
                <GizmoSpinner />
              ) : error ? (
                <p className="py-8 text-center">{error.message}</p>
              ) : standings.rows.length === 0 ? (
                <p className="py-8 text-center">{t('results:empty')}</p>
              ) : (
                <div className={styles.standingsScroll}>
                  <table className={styles.standingsTable}>
                    <thead>
                      <tr>
                        <th title={t('results:standings.place')}>#</th>
                        <th>{t('results:standings.name')}</th>
                        <th>Log</th>
                        <th>{t('results:standings.grade')}</th>
                        <th title={t('results:standings.solvedHint')}>+</th>
                        <th title={t('results:standings.attemptsHint')}>
                          {t('results:standings.attemptsColumn')}
                        </th>
                        {standings.tasks.map((task, index) => (
                          <th
                            key={`${task.contestId}-${task.index}`}
                            title={
                              task.problemName ||
                              `${task.contestId}${task.index}`
                            }
                          >
                            <a
                              href={`https://codeforces.com/contest/${task.contestId}/problem/${encodeURIComponent(task.index)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.standingsTaskLink}
                            >
                              {index + 1}
                            </a>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {standings.rows.map((row) => {
                        const logQuery = new URLSearchParams({
                          fYear: String(dateParams('f', fromDate).fyear),
                          fMonth: String(dateParams('f', fromDate).fmonth),
                          fDay: String(dateParams('f', fromDate).fday),
                          tYear: String(dateParams('t', toDate).tyear),
                          tMonth: String(dateParams('t', toDate).tmonth),
                          tDay: String(dateParams('t', toDate).tday),
                        });
                        return (
                          <tr key={row.handle}>
                            <td>{row.place}</td>
                            <td className={styles.standingsName}>
                              {nameCell(row.handle, row.name)}
                            </td>
                            <td>
                              <Link
                                href={`/protocol/${encodeURIComponent(row.handle)}?${logQuery.toString()}`}
                              >
                                Log
                              </Link>
                            </td>
                            <td>{row.grade || '—'}</td>
                            <td>{row.solvedCount}</td>
                            <td>{row.totalAttempts}</td>
                            {row.results.map((cell, index) => (
                              <td
                                key={`${row.handle}-${index}`}
                                className={
                                  cell.status === 'solved'
                                    ? styles.standingsSolved
                                    : cell.status === 'attempted'
                                      ? styles.standingsAttempted
                                      : styles.standingsEmpty
                                }
                                title={
                                  cell.status === 'empty'
                                    ? ''
                                    : `${cell.attempts} ${t('results:standings.attemptsHint')}`
                                }
                              >
                                {cell.value}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {view === 'types' && (
            <>
              <h2 className="mb-2 mt-6 text-xl font-bold">
                {t('results:types.title', { division: divisionLabel })}
              </h2>
              <p className="mb-3 text-sm">{t('results:types.hint')}</p>
              <div className="tableToolbar">
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => {
                    setView('matrix');
                    setSort('all', 'desc');
                  }}
                >
                  ← {t('results:navigation.backToDivisions')}
                </button>
              </div>
              <Table
                columns={typeTableColumns}
                data={sorted(
                  typeRows.filter(
                    (row) =>
                      !selectedTypeColumn ||
                      Number(row[selectedTypeColumn] ?? 0) > 0,
                  ),
                ).map((row) => ({ ...row, id: row.handle }))}
                isLoading={detailLoading}
                error={detailError}
                {...tableSort}
              />
            </>
          )}

          {view === 'tasks' && selectedUser && (
            <>
              <h2 className="mb-2 mt-6 text-xl font-bold">
                {t('results:tasks.title', {
                  name: selectedUser.name || selectedUser.handle,
                })}
              </h2>
              <p className="mb-3 text-sm">{t('results:tasks.hint')}</p>
              <div className="tableToolbar">
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => {
                    setView('types');
                    setSort(selectedTypeColumn ?? 'total', 'desc');
                  }}
                >
                  ← {t('results:navigation.backToTypes')}
                </button>
              </div>
              <Table
                columns={taskColumns}
                data={sorted(tasks).map((task) => ({
                  ...task,
                  id: `${task.contestId}-${task.index}`,
                }))}
                isLoading={tasksLoading}
                error={tasksError}
                {...tableSort}
              />
            </>
          )}

          {view === 'tags' && (
            <>
              <h2 className="mb-2 mt-6 text-xl font-bold">
                {t('results:tagMatrix.title')}
              </h2>
              <p className="mb-3 text-sm">{t('results:tagMatrix.hint')}</p>
              {tagGroupsError && (
                <div role="alert" className="py-3 text-center">
                  <p>{tagGroupsError.message}</p>
                  <button
                    type="button"
                    className="actionButton mt-2"
                    disabled={tagGroupsLoading}
                    onClick={() => void fetchTagGroupPage(tagGroupStart)}
                  >
                    {t('results:filters.refresh')}
                  </button>
                </div>
              )}
              {tagGroupsTotal === 0 && !tagGroupsLoading ? (
                <div className="text-center py-10">{t('common:noData')}</div>
              ) : (
                <Table
                  columns={tagColumns}
                  data={tagUsers}
                  isLoading={tagLoading || tagGroupsLoading}
                  error={tagError}
                  stickyFirstColumn
                />
              )}
              <div className={styles.tagPaging}>
                <button
                  type="button"
                  className="actionButton"
                  disabled={tagGroupsLoading || tagGroupStart === 0}
                  onClick={() =>
                    void fetchTagGroupPage(Math.max(0, tagGroupStart - 8))
                  }
                >
                  {t('results:tagMatrix.previous8')}
                </button>
                <button
                  type="button"
                  className="actionButton"
                  disabled={
                    tagGroupsLoading ||
                    tagGroupStart + tagGroups.length >= tagGroupsTotal
                  }
                  onClick={() =>
                    void fetchTagGroupPage(tagGroupStart + tagGroups.length)
                  }
                >
                  {t('results:tagMatrix.next8')}
                </button>
                <button
                  type="button"
                  className="actionButton"
                  disabled={
                    tagGroupsLoading ||
                    tagGroupStart + tagGroups.length >= tagGroupsTotal
                  }
                  onClick={() =>
                    void fetchTagGroupPage(
                      tagGroupStart + tagGroups.length,
                      true,
                    )
                  }
                >
                  {t('results:tagMatrix.loadMore8')}
                </button>
                <span className={styles.tagPagingCount}>
                  {tagGroupsTotal > 0
                    ? `${tagGroupStart + 1}–${tagGroupStart + tagGroups.length} / ${tagGroupsTotal}`
                    : ''}
                </span>
              </div>
            </>
          )}

          {view === 'tagTasks' && selectedUser && (
            <>
              <h2 className="mb-2 mt-6 text-xl font-bold">
                {t('results:tagMatrix.tasksTitle', {
                  name: selectedUser.name || selectedUser.handle,
                  tag: selectedTag,
                })}
              </h2>
              <div className="tableToolbar">
                <button
                  type="button"
                  className="actionButton"
                  onClick={() => setView('tags')}
                >
                  ← {t('results:tagMatrix.back')}
                </button>
              </div>
              <Table
                columns={tagTaskColumns}
                data={tagTasks.map((task) => ({
                  ...task,
                  id: `${task.contestId}-${task.index}`,
                }))}
                isLoading={tagTasksLoading}
                error={tagTasksError}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
export default function ResultsPage() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <ResultsClientPage />
    </Suspense>
  );
}
