'use client';

import {
  Suspense,
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import DatePicker from 'react-datepicker';
import Link from 'next/link';
import 'react-datepicker/dist/react-datepicker.css';
import {
  getUsersProtocol,
  GetUsersProtocolArgs,
} from '../services/submissions';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import { Table } from '@/app/components/Table';
import { Column } from '@/app/models/TableTypes';
import { UsersProtocolForTable, UsersProtocol } from '../models/Submission';
import { usePageFilters } from '@/hooks/usePageFilters';
import { useRouter } from 'next/navigation';
import { unixToFormattedDateTime } from '@/libs/date';
import sidebarStyles from '../components/filter-sidebar.module.css';
import { useFilterPanelCollapsed } from '../services/ui-settings';
import { ratingContent, ratingStyle } from '@/libs/rating';

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'year';
const datePresets: DatePreset[] = [
  'today',
  'yesterday',
  'week',
  'month',
  'year',
];

function presetRange(preset: DatePreset) {
  const endDate = new Date();
  endDate.setHours(0, 0, 0, 0);
  const startDate = new Date(endDate);
  switch (preset) {
    case 'today':
      break;
    case 'yesterday':
      startDate.setDate(startDate.getDate() - 1);
      endDate.setDate(endDate.getDate() - 1);
      break;
    case 'week':
      startDate.setDate(startDate.getDate() - 6);
      break;
    case 'month':
      startDate.setDate(startDate.getDate() - 29);
      break;
    case 'year':
      startDate.setMonth(0, 1);
      break;
  }
  return { from: startDate, to: endDate };
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function ProtocolClientPage() {
  const { t } = useTranslation('protocol');

  const router = useRouter();
  const {
    searchParams,
    setQueryParams,
    ready: filtersReady,
  } = usePageFilters('protocol', [
    'range',
    'fyear',
    'fmonth',
    'fday',
    'tyear',
    'tmonth',
    'tday',
    'contestid',
  ]);
  const range = useMemo(() => {
    const value = searchParams.get('range');
    return datePresets.includes(value as DatePreset)
      ? (value as DatePreset)
      : null;
  }, [searchParams]);

  const isMounted = useRef(true);
  const [submissions, setSubmissions] = useState<UsersProtocol[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const fromDate = useMemo(() => {
    if (range) return presetRange(range).from;
    const year = searchParams.get('fyear');
    const month = searchParams.get('fmonth');
    const day = searchParams.get('fday');

    if (year && month && day) {
      return new Date(Number(year), Number(month) - 1, Number(day));
    }

    return new Date();
  }, [searchParams, range]);

  const toDate = useMemo(() => {
    if (range) return presetRange(range).to;
    const year = searchParams.get('tyear');
    const month = searchParams.get('tmonth');
    const day = searchParams.get('tday');

    if (year && month && day) {
      return new Date(Number(year), Number(month) - 1, Number(day));
    }

    return new Date();
  }, [searchParams, range]);

  const contestId = useMemo(() => {
    const id = searchParams.get('contestid');
    return id ? Number(id) : null;
  }, [searchParams]);

  const filters = useMemo(
    () => ({
      fYear: fromDate.getFullYear(),
      fMonth: fromDate.getMonth() + 1,
      fDay: fromDate.getDate(),
      tYear: toDate.getFullYear(),
      tMonth: toDate.getMonth() + 1,
      tDay: toDate.getDate(),
      contestId,
    }),
    [fromDate, toDate, contestId],
  );

  const debouncedFilters = filters;
  const {
    fYear: debouncedFYear,
    fMonth: debouncedFMonth,
    fDay: debouncedFDay,
    tYear: debouncedTYear,
    tMonth: debouncedTMonth,
    tDay: debouncedTDay,
    contestId: debouncedContestId,
  } = debouncedFilters || {};

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const args = new GetUsersProtocolArgs(
      debouncedFYear,
      debouncedFMonth,
      debouncedFDay,
      debouncedTYear,
      debouncedTMonth,
      debouncedTDay,
      debouncedContestId,
    );

    try {
      const response = await getUsersProtocol(args);
      if (!isMounted.current) return;
      if (!response.ok)
        throw new Error(t('common:error', { statusCode: response.status }));

      const data = await response.json();
      setSubmissions(data || []);
    } catch (err) {
      if (!isMounted.current) return;
      setError(err as Error);
      setSubmissions([]);
    } finally {
      if (!isMounted.current) return;
      setIsLoading(false);
    }
  }, [
    debouncedFYear,
    debouncedFMonth,
    debouncedFDay,
    debouncedTYear,
    debouncedTMonth,
    debouncedTDay,
    debouncedContestId,
    t,
  ]);

  useEffect(() => {
    isMounted.current = true;
    if (filtersReady) fetchData();
    return () => {
      isMounted.current = false;
    };
  }, [fetchData, filtersReady]);

  const [isFiltersCollapsed, setIsFiltersCollapsed, filterShellClassName] =
    useFilterPanelCollapsed('protocol');
  const [draftFrom, setDraftFrom] = useState<Date>(fromDate);
  const [draftTo, setDraftTo] = useState<Date>(toDate);
  const [draftContestId, setDraftContestId] = useState(
    contestId === null ? '' : String(contestId),
  );

  useEffect(() => {
    setDraftFrom(fromDate);
    setDraftTo(toDate);
    setDraftContestId(contestId === null ? '' : String(contestId));
  }, [fromDate, toDate, contestId]);

  const applyFilters = (from: Date, to: Date, contest: string) => {
    const preset = datePresets.find((value) => {
      const presetDates = presetRange(value);
      return sameDay(presetDates.from, from) && sameDay(presetDates.to, to);
    });
    if (preset) {
      setQueryParams({
        range: preset,
        fyear: null,
        fmonth: null,
        fday: null,
        tyear: null,
        tmonth: null,
        tday: null,
        contestid: contest === '' ? null : Number(contest),
      });
      return;
    }
    setQueryParams({
      range: null,
      fyear: from.getFullYear(),
      fmonth: from.getMonth() + 1,
      fday: from.getDate(),
      tyear: to.getFullYear(),
      tmonth: to.getMonth() + 1,
      tday: to.getDate(),
      contestid: contest === '' ? null : Number(contest),
    });
  };

  const resetFilters = () => {
    const { from, to } = presetRange('today');
    setDraftFrom(from);
    setDraftTo(to);
    setDraftContestId('');
    applyFilters(from, to, '');
  };

  const columns: Column<UsersProtocolForTable>[] = useMemo(
    () => [
      {
        key: 'lastTime',
        header: t('protocol:tableHeaders.lastTime'),
        accessor: 'lastTime',
        render: (item) => unixToFormattedDateTime(item.lastTime, t),
      },
      {
        key: 'userName',
        header: t('protocol:tableHeaders.userName'),
        accessor: 'userName',
        render: (item) => (
          <span
            style={ratingStyle(item.rating)}
            title={item.rating ? `${item.handle} · ${item.rating}` : item.handle}
          >
            {ratingContent(item.userName, item.rating)}
          </span>
        ),
      },
      {
        key: 'contestsCount',
        header: t('protocol:tableHeaders.contestsCount'),
        accessor: 'contestsCount',
      },
      {
        key: 'solvedCount',
        header: t('protocol:tableHeaders.solvedCount'),
        accessor: 'solvedCount',
      },
    ],
    [t],
  );

  const tableData: UsersProtocolForTable[] = submissions.map((sub) => ({
    ...sub,
    id: sub.userName,
  }));

  const open = (sub: UsersProtocolForTable) =>
    router.push(
      `/protocol/${encodeURIComponent(sub.handle)}?` +
        `fDay=${debouncedFDay}&fMonth=${debouncedFMonth}&fYear=${debouncedFYear}` +
        `&tDay=${debouncedTDay}&tMonth=${debouncedTMonth}&tYear=${debouncedTYear}`,
    );

  return (
    <div className="flex flex-col md:flex-row gap-8 items-start mt-6">
      <div className={filterShellClassName}>
        <aside className={sidebarStyles.sidebar}>
          <div className={sidebarStyles.scrollArea}>
            <div className={sidebarStyles.section}>
              <div className={sidebarStyles.title}>
                {t('protocol:filtersTitle')}
              </div>
              <div className={sidebarStyles.toggleList}>
                {datePresets.map((preset) => {
                  const range = presetRange(preset);
                  const active =
                    sameDay(range.from, draftFrom) &&
                    sameDay(range.to, draftTo);
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={sidebarStyles.toggleBtn}
                      aria-pressed={active}
                      onClick={() => {
                        setDraftFrom(range.from);
                        setDraftTo(range.to);
                      }}
                    >
                      {t(`protocol:quickRanges.${preset}`)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="fromDate" className={sidebarStyles.title}>
                {t('protocol:filters.fromDate')}
              </label>
              <DatePicker
                id="fromDate"
                selected={draftFrom}
                onChange={(date: Date | null) => date && setDraftFrom(date)}
                dateFormat="dd.MM.yyyy"
                wrapperClassName="w-full"
                className={sidebarStyles.inputText}
              />
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="toDate" className={sidebarStyles.title}>
                {t('protocol:filters.toDate')}
              </label>
              <DatePicker
                id="toDate"
                selected={draftTo}
                onChange={(date: Date | null) => date && setDraftTo(date)}
                dateFormat="dd.MM.yyyy"
                wrapperClassName="w-full"
                className={sidebarStyles.inputText}
              />
            </div>
            <div className={sidebarStyles.section}>
              <label htmlFor="setContestId" className={sidebarStyles.title}>
                {t('protocol:filters.setContestId')}
              </label>
              <input
                id="setContestId"
                type="number"
                min={0}
                value={draftContestId}
                onChange={(e) => setDraftContestId(e.target.value)}
                className={sidebarStyles.inputText}
              />
            </div>
          </div>
          <div className={sidebarStyles.applyWrapper}>
            <button
              type="button"
              className={sidebarStyles.applyBtn}
              onClick={() => applyFilters(draftFrom, draftTo, draftContestId)}
            >
              {t('problem:filters.apply')}
            </button>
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
      </div>

      <div className="flex-1 w-full min-w-0">
        <h1 className="text-3xl w-full text-center font-bold mb-6">
          {t('protocol:protocolTableTitle')}
        </h1>

        <div className="mb-3 text-center">
          <Link
            href={`/results?${new URLSearchParams({ ...(range ? { range } : { fyear: String(debouncedFYear), fmonth: String(debouncedFMonth), fday: String(debouncedFDay), tyear: String(debouncedTYear), tmonth: String(debouncedTMonth), tday: String(debouncedTDay) }), ...(contestId ? { contestid: String(contestId) } : {}) })}`}
            className="actionButton"
          >
            {t('protocol:resultsLink')}
          </Link>
        </div>

        <Table
          columns={columns}
          data={tableData}
          isLoading={isLoading}
          error={error}
          onRowClick={open}
        />
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <ProtocolClientPage />
    </Suspense>
  );
}
