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
import { useQueryState } from '@/hooks/useQueryState';
import { useDebounce } from '@/hooks/useDebounce';
import { unixToFormattedDateTime } from '@/libs/date';

function dateForPicker(year: number, month: number, day: number): Date {
  // JavaScript treats constructor years 0..99 as 1900..1999; setFullYear preserves year 0.
  const date = new Date(year >= 0 && year <= 99 ? 2000 + year : year, month - 1, day);
  if (year >= 0 && year <= 99) date.setFullYear(year);
  return date;
}

function dateParts(date: Date) {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

function ProtocolClientPage() {
  const { t } = useTranslation('protocol');

  const defaultFilters = useMemo(() => {
    // Use the protocol's UTC+3 calendar date, independent of the browser timezone.
    const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
    return {
      fyear: now.getUTCFullYear(),
      fmonth: now.getUTCMonth() + 1,
      fday: now.getUTCDate(),
      tyear: now.getUTCFullYear(),
      tmonth: now.getUTCMonth() + 1,
      tday: now.getUTCDate(),
      contestid: null,
    };
  }, []);

  const { searchParams, setQueryParams } = useQueryState(defaultFilters);

  const isMounted = useRef(true);
  const [submissions, setSubmissions] = useState<UsersProtocol[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const fromDate = useMemo(() => {
    const year = searchParams.get('fyear');
    const month = searchParams.get('fmonth');
    const day = searchParams.get('fday');

    if (year && month && day) {
      return dateForPicker(Number(year), Number(month), Number(day));
    }

    return new Date();
  }, [searchParams]);

  const toDate = useMemo(() => {
    const year = searchParams.get('tyear');
    const month = searchParams.get('tmonth');
    const day = searchParams.get('tday');

    if (year && month && day) {
      return dateForPicker(Number(year), Number(month), Number(day));
    }

    return new Date();
  }, [searchParams]);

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

  const debouncedFilters = useDebounce(filters, 500);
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
    fetchData();
    return () => {
      isMounted.current = false;
    };
  }, [fetchData]);

  const applyPreset = (preset: 'today' | 'yesterday' | 'week' | 'month' | 'year') => {
    const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(end);

    if (preset === 'yesterday') {
      start.setUTCDate(start.getUTCDate() - 1);
      end.setUTCDate(end.getUTCDate() - 1);
    } else if (preset === 'week') {
      start.setUTCDate(start.getUTCDate() - 6);
    } else if (preset === 'month') {
      start.setUTCDate(start.getUTCDate() - 29);
    } else if (preset === 'year') {
      start.setUTCMonth(0, 1);
    }

    const from = { year: start.getUTCFullYear(), month: start.getUTCMonth() + 1, day: start.getUTCDate() };
    const to = { year: end.getUTCFullYear(), month: end.getUTCMonth() + 1, day: end.getUTCDate() };
    setQueryParams({
      fyear: from.year, fmonth: from.month, fday: from.day,
      tyear: to.year, tmonth: to.month, tday: to.day,
    });
  };

  const handleFromDateChange = (date: Date | null) => {
    if (date) {
      setQueryParams({
        fyear: date.getFullYear(),
        fmonth: date.getMonth() + 1,
        fday: date.getDate(),
      });
    }
  };

  const handleToDateChange = (date: Date | null) => {
    if (date) {
      setQueryParams({
        tyear: date.getFullYear(),
        tmonth: date.getMonth() + 1,
        tday: date.getDate(),
      });
    }
  };

  const handleContestIdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQueryParams({
      contestid: e.target.value === '' ? null : Number(e.target.value),
    });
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

  return (
    <>
      <h1 className="text-3xl w-full text-center font-bold my-5">
        {t('protocol:protocolTableTitle')}
      </h1>

      <div className="mb-3 text-center">
        <Link href={`/results?${searchParams.toString()}`} className="text-blue-600 underline">
          Таблицы результатов за выбранные даты
        </Link>
      </div>

      <div className="m-auto rounded-md h-fit px-4 py-2 w-fit bg-background-shade">
        <div className="text-center">{t('protocol:filtersTitle')}</div>
        <div className="mb-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => applyPreset('today')} className="rounded border px-3 py-1">Сегодня</button>
          <button type="button" onClick={() => applyPreset('yesterday')} className="rounded border px-3 py-1">Вчера</button>
          <button type="button" onClick={() => applyPreset('week')} className="rounded border px-3 py-1">Неделя</button>
          <button type="button" onClick={() => applyPreset('month')} className="rounded border px-3 py-1">Месяц</button>
          <button type="button" onClick={() => applyPreset('year')} className="rounded border px-3 py-1">Год</button>
        </div>
        <div className="flex flex-wrap items-center">
          <label htmlFor="fromDate" className="mr-2">
            {t('protocol:filters.fromDate')}
          </label>
          <DatePicker
            id="fromDate"
            selected={fromDate}
            onChange={handleFromDateChange}
            dateFormat="dd.MM.yyyy"
            className="border-[1.5px] w-[150px] border-solid border-black rounded-[6px] px-2 py-1 bg-[--background] mr-4"
          />
          <label htmlFor="toDate" className="mr-2">
            {t('protocol:filters.toDate')}
          </label>
          <DatePicker
            id="toDate"
            selected={toDate}
            onChange={handleToDateChange}
            dateFormat="dd.MM.yyyy"
            className="border-[1.5px] w-[150px] border-solid border-black rounded-[6px] px-2 py-1 bg-[--background] mr-4"
          />
          <label htmlFor="setContestId" className="mr-2">
            {t('protocol:filters.setContestId')}
          </label>
          <input
            id="setContestId"
            type="number"
            min={0}
            value={contestId ?? ''}
            onChange={handleContestIdChange}
            className="border-[1.5px] w-[150px] border-solid border-black rounded-[6px] px-2 py-1 bg-[--background]"
          />
        </div>
      </div>

      <Table
        columns={columns}
        data={tableData}
        isLoading={isLoading}
        error={error}
        onRowClick={(sub) =>
          window.open(
            `/etrx2/protocol/${sub.handle}?` +
              `fDay=${debouncedFDay}&fMonth=${debouncedFMonth}&fYear=${debouncedFYear}` +
              `&tDay=${debouncedTDay}&tMonth=${debouncedTMonth}&tYear=${debouncedTYear}`,
          )
        }
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <ProtocolClientPage />
    </Suspense>
  );
}
