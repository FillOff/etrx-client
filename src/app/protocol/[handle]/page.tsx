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
import 'react-datepicker/dist/react-datepicker.css';
import {
  getUserProtocol,
  getUserTasksProtocol,
  GetUserProtocolArgs,
} from '../../services/submissions';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import { Table } from '@/app/components/Table';
import { Column } from '@/app/models/TableTypes';
import {
  UserProtocol,
  UserProtocolForTable,
  UserTaskProtocol,
  UserTaskProtocolForTable,
} from '../../models/Submission';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import BackButton from '@/app/components/back-button';
import { User } from '@/app/models/User';
import { getUser } from '@/app/services/users';
import { unixToFormattedDateTime } from '@/libs/date';
import {
  LadderReport,
  ladderApi,
  problemUrl,
  solutionViewerHref,
} from '@/app/services/ladder';

function ProtocolClientPage() {
  const { t } = useTranslation('protocol');

  const handle = String(useParams().handle);

  const searchParams = useSearchParams();
  const router = useRouter();

  const fromToDate = useMemo(() => {
    return {
      fYear: Number(searchParams.get('fYear')),
      fMonth: Number(searchParams.get('fMonth')),
      fDay: Number(searchParams.get('fDay')),
      tYear: Number(searchParams.get('tYear')),
      tMonth: Number(searchParams.get('tMonth')),
      tDay: Number(searchParams.get('tDay')),
    };
  }, [searchParams]);

  const isMounted = useRef(true);

  const [user, setUser] = useState<User>();
  const [submissions, setSubmissions] = useState<UserProtocol[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const args = new GetUserProtocolArgs(
      handle,
      fromToDate.fYear,
      fromToDate.fMonth,
      fromToDate.fDay,
      fromToDate.tYear,
      fromToDate.tMonth,
      fromToDate.tDay,
    );

    try {
      const response = await getUserProtocol(args);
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
  }, [t, handle, fromToDate]);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const userResponse = await getUser(handle);
        if (!userResponse.ok)
          throw new Error(
            t('common:error', { statusCode: userResponse.status }),
          );
        const user: User = await userResponse.json();
        setUser(user);
      } catch (err) {
        setError(err as Error);
      }
    };

    fetchUser();
  }, [t, handle]);

  useEffect(() => {
    isMounted.current = true;
    fetchData();
    return () => {
      isMounted.current = false;
    };
  }, [fetchData]);

  const columns: Column<UserProtocolForTable>[] = useMemo(
    () => [
      {
        key: 'lastTime',
        header: t('protocol:tableHeaders.lastTime'),
        accessor: 'lastTime',
        render: (item) => unixToFormattedDateTime(item.lastTime, t),
      },
      {
        key: 'contestId',
        header: t('protocol:tableHeaders.contestId'),
        accessor: 'contestId',
      },
      {
        key: 'solvedCount',
        header: t('protocol:tableHeaders.solvedCount'),
        accessor: 'solvedCount',
      },
    ],
    [t],
  );

  const tableData: UserProtocolForTable[] = submissions.map((sub) => ({
    ...sub,
    id: `${sub.contestId}`,
  }));

  const open = (sub: UserProtocolForTable) =>
    router.push(
      `/protocol/${encodeURIComponent(handle)}/${sub.contestId}?` +
        `fDay=${fromToDate.fDay}&fMonth=${fromToDate.fMonth}&fYear=${fromToDate.fYear}` +
        `&tDay=${fromToDate.tDay}&tMonth=${fromToDate.tMonth}&tYear=${fromToDate.tYear}`,
    );

  return (
    <>
      <h1 className="text-3xl w-full text-center font-bold my-5">{`${t('protocol:protocolTableTitle')}: ${user?.lastName} ${user?.firstName}`}</h1>

      <div className="tableToolbar">
        <BackButton fallback="/protocol" />
      </div>
      <Table
        columns={columns}
        data={tableData}
        isLoading={isLoading}
        error={error}
        onRowClick={open}
      />
    </>
  );
}

function TaskProtocolClientPage({ handle }: { handle: string }) {
  const { t, i18n } = useTranslation('protocol');
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User>();
  const [submissions, setSubmissions] = useState<UserTaskProtocol[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const filterQuery = useMemo(() => {
    const query = new URLSearchParams();
    query.set('division', searchParams.get('division') || 'Div4');
    for (const rating of searchParams.getAll('rating'))
      query.append('rating', rating);
    const difficulty = searchParams.get('difficulty');
    if (difficulty) query.set('difficulty', difficulty);
    for (const tag of searchParams.getAll('tags'))
      query.append('tags', tag);
    query.set(
      'exactTags',
      searchParams.get('exactTags') === 'true' ? 'true' : 'false',
    );
    query.set('lang', searchParams.get('lang') || i18n.language || 'ru');
    return query.toString();
  }, [searchParams, i18n.language]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const reportResponse = await fetch(`${ladderApi}/report?${filterQuery}`);
        if (!reportResponse.ok)
          throw new Error(
            t('common:error', { statusCode: reportResponse.status }),
          );
        const report = (await reportResponse.json()) as LadderReport;
        const taskKeys = report.tasks.map(
          (task) => `${task.contestId}:${task.index}`,
        );
        if (taskKeys.length === 0) {
          if (active) setSubmissions([]);
          return;
        }
        const response = await getUserTasksProtocol(handle, taskKeys);
        if (!response.ok)
          throw new Error(
            t('common:error', { statusCode: response.status }),
          );
        const data = await response.json();
        if (active) setSubmissions(data || []);
      } catch (err) {
        if (!active) return;
        setError(err as Error);
        setSubmissions([]);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [filterQuery, handle, t]);

  useEffect(() => {
    let active = true;
    getUser(handle)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (active && data) setUser(data as User);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [handle]);

  const displayName = user
    ? `${user.lastName} ${user.firstName}`.trim() || handle
    : handle;

  const columns: Column<UserTaskProtocolForTable>[] = useMemo(
    () => [
      {
        key: 'time',
        header: t('protocol:tableHeaders.time'),
        accessor: 'time',
        render: (item) => unixToFormattedDateTime(item.time, t),
      },
      {
        key: 'contestId',
        header: t('protocol:tableHeaders.contestId'),
        accessor: 'contestId',
      },
      {
        key: 'index',
        header: t('protocol:tableHeaders.problem'),
        accessor: 'index',
        render: (item) => (
          <a
            href={problemUrl({
              contestId: item.contestId,
              index: item.index,
              gym: item.gym,
              source: item.source,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {item.contestId}
            {item.index}
            {item.problemName ? ` · ${item.problemName}` : ''}
          </a>
        ),
      },
      {
        key: 'verdict',
        header: t('protocol:tableHeaders.verdict'),
        accessor: 'verdict',
        render: (item) => {
          const label = item.verdict || '-';
          const style = {
            color: item.verdict === 'OK' ? '#2e7d32' : '#c62828',
            fontWeight: 600,
          };
          if (item.submissionId == null) return <span style={style}>{label}</span>;
          return (
            <Link
              href={solutionViewerHref(item, item.submissionId, {
                handle,
                name: displayName,
              })}
              target="_blank"
              rel="noopener noreferrer"
              style={style}
              className="underline"
            >
              {label}
            </Link>
          );
        },
      },
      {
        key: 'programmingLanguage',
        header: t('protocol:tableHeaders.programmingLanguage'),
        accessor: 'programmingLanguage',
      },
      {
        key: 'participantType',
        header: t('protocol:tableHeaders.participantType'),
        accessor: 'participantType',
      },
    ],
    [t, handle, displayName],
  );

  const tableData: UserTaskProtocolForTable[] = submissions.map(
    (submission, index) => ({
      ...submission,
      id: `${submission.submissionId}-${index}`,
    }),
  );

  return (
    <>
      <h1 className="text-3xl w-full text-center font-bold my-5">
        {t('protocol:taskProtocolTitle', { name: displayName })}
      </h1>
      <div className="tableToolbar">
        <BackButton fallback="/ladder/report" />
      </div>
      {!isLoading && !error && submissions.length === 0 ? (
        <p className="text-center py-10">{t('protocol:taskProtocolEmpty')}</p>
      ) : (
        <Table
          columns={columns}
          data={tableData}
          isLoading={isLoading}
          error={error}
        />
      )}
    </>
  );
}

function ProtocolEntry() {
  const params = useParams();
  const searchParams = useSearchParams();
  const handle = String(params.handle ?? '');
  if (searchParams.has('division')) {
    return <TaskProtocolClientPage handle={handle} />;
  }
  return <ProtocolClientPage />;
}

export default function Page() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <ProtocolEntry />
    </Suspense>
  );
}
