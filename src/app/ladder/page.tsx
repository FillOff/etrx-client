'use client';

import { useEffect, useState } from 'react';
import useSWRInfinite from 'swr/infinite';
import { useProblemPreferences } from '@/hooks/useProblemPreferences';
import { ladderPreferencesStore } from '../services/ladder-preferences';
import { useAuth } from '../components/auth-provider';
import { apiFetch } from '../services/auth';
import { syncProgress } from '../services/problems';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import {
  fetchLadderData,
  Ladder,
  ladderApi,
  LadderLevel,
  problemUrl,
  participantReportUrl,
} from '../services/ladder';
import styles from './page.module.css';
import progressStyles from '../problem/progress.module.css';
import sidebarStyles from '../components/filter-sidebar.module.css';
import { CollapsibleGrid } from '../components/filter-sidebar';
import { useFilterPanelCollapsed } from '../services/ui-settings';

async function fetchAccountLadder([url]: readonly [
  string,
  string | null,
  string | null,
]): Promise<Ladder> {
  const response = await apiFetch('/api/ladder' + url.slice(ladderApi.length));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export default function LadderPage() {
  const { t, i18n } = useTranslation();
  const { authenticated, handle, loading: authLoading } = useAuth();
  const owner = authenticated ? handle : null;
  const progress = useSWR(
    !authLoading && owner ? ['ladder-progress-sync', owner] : null,
    () => syncProgress(),
    { refreshInterval: 60_000 },
  );
  const progressRevision = progress.data?.lastSuccessAt ?? null;
  const {
    searchParams: params,
    setQueryParams,
    ready: preferencesReady,
  } = useProblemPreferences(
    authenticated ? handle : null,
    authLoading,
    ladderPreferencesStore,
  );
  const division = params.get('division') || '';
  const difficulty = params.get('difficulty') || '';
  const selectedTags = params.getAll('tags');
  const rating = params.get('rating') || '';
  const selectedTagsKey = selectedTags.join('\n');
  const [isFiltersCollapsed, setIsFiltersCollapsed, filterShellClassName] =
    useFilterPanelCollapsed('ladder');
  const [draft, setDraft] = useState({
    division,
    rating,
    difficulty,
    tags: selectedTags,
  });
  useEffect(() => {
    setDraft({
      division,
      rating,
      difficulty,
      tags: selectedTagsKey ? selectedTagsKey.split('\n') : [],
    });
  }, [division, rating, difficulty, selectedTagsKey]);
  const ratingQuery = new URLSearchParams({ division: draft.division });
  const ratings = useSWR(
    preferencesReady && draft.division
      ? ladderApi + '/ratings?' + ratingQuery
      : null,
    fetchLadderData<number[]>,
  );
  useEffect(() => {
    if (
      preferencesReady &&
      ratings.data &&
      draft.rating &&
      !ratings.data.includes(Number(draft.rating))
    ) {
      setDraft((value) => ({ ...value, rating: '', tags: [] }));
      if (draft.division === division && draft.rating === rating)
        setQueryParams({ rating: null });
    }
  }, [
    preferencesReady,
    ratings.data,
    draft.rating,
    draft.division,
    division,
    rating,
    setQueryParams,
  ]);
  const levels = useSWR(ladderApi + '/levels', fetchLadderData<LadderLevel[]>);
  const difficultyQuery = new URLSearchParams({ division: draft.division });
  if (draft.rating) difficultyQuery.set('rating', draft.rating);
  const difficulties = useSWR(
    preferencesReady && draft.division
      ? ladderApi + '/difficulties?' + difficultyQuery
      : null,
    fetchLadderData<number[]>,
  );
  useEffect(() => {
    if (
      preferencesReady &&
      difficulties.data &&
      draft.difficulty &&
      !difficulties.data.includes(Number(draft.difficulty))
    ) {
      setDraft((value) => ({ ...value, difficulty: '', tags: [] }));
      if (
        draft.division === division &&
        draft.rating === rating &&
        draft.difficulty === difficulty
      )
        setQueryParams({ difficulty: null });
    }
  }, [
    preferencesReady,
    difficulties.data,
    draft.difficulty,
    draft.division,
    draft.rating,
    division,
    rating,
    difficulty,
    setQueryParams,
  ]);
  const query = new URLSearchParams(params.toString());
  query.set('lang', i18n.language || 'ru');
  const selection = query.toString();
  const ladder = useSWRInfinite(
    (page, previous: Ladder | null) => {
      if (
        authLoading ||
        !preferencesReady ||
        !division ||
        (previous && previous.groups.length < 8)
      )
        return null;
      const pageQuery = new URLSearchParams(selection);
      pageQuery.set('groupOffset', String(page * 8));
      pageQuery.set('groupLimit', '8');
      pageQuery.set('includeProblems', 'false');
      return [ladderApi + '?' + pageQuery, owner, progressRevision] as const;
    },
    fetchAccountLadder,
    { revalidateFirstPage: false, persistSize: false },
  );
  const firstPage = ladder.data?.[0];
  const groups = ladder.data?.flatMap((page) => page.groups) || [];
  const loadingMore =
    ladder.isValidating ||
    Boolean(ladder.data && !ladder.data[ladder.size - 1]);
  const divisions = [...new Set(levels.data?.map((level) => level.division))];

  const draftMatchesApplied =
    draft.division === division &&
    draft.rating === rating &&
    draft.difficulty === difficulty;

  function changeDraft(
    key: 'division' | 'rating' | 'difficulty',
    value: string,
  ) {
    setDraft((current) => ({
      ...current,
      [key]: value,
      tags: [],
      ...(key === 'division' ? { rating: '', difficulty: '' } : {}),
    }));
  }

  function toggleTag(tag: string) {
    setDraft((current) => ({
      ...current,
      tags: current.tags.includes(tag)
        ? current.tags.filter((value) => value !== tag)
        : [...current.tags, tag],
    }));
  }

  function applyFilters() {
    setQueryParams({
      division: draft.division || null,
      rating: draft.rating || null,
      difficulty: draft.difficulty || null,
      tags: draft.tags.length > 0 ? draft.tags : null,
    });
  }

  function resetFilters() {
    setDraft({ division: '', rating: '', difficulty: '', tags: [] });
    setQueryParams({
      division: null,
      rating: null,
      difficulty: null,
      tags: null,
    });
  }

  return (
    <main className={styles.page}>
      <div className="flex flex-col md:flex-row gap-8 items-start mt-6">
        <div className={filterShellClassName}>
          <aside className={sidebarStyles.sidebar}>
            <fieldset
              className={styles.sidebarFields}
              disabled={!preferencesReady}
            >
              <div className={sidebarStyles.section}>
                <label className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.division')}
                  </span>
                  <select
                    className={sidebarStyles.inputText}
                    value={draft.division}
                    onChange={(e) => changeDraft('division', e.target.value)}
                  >
                    <option value="">{t('ladder:choose')}</option>
                    {divisions.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                {Boolean(levels.data?.length) && !draft.division && (
                  <p className={sidebarStyles.caption}>
                    {t('ladder:selectLevel')}
                  </p>
                )}
              </div>
              <div className={sidebarStyles.section}>
                <label className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.rating')}
                  </span>
                  <select
                    className={sidebarStyles.inputText}
                    disabled={
                      !draft.division ||
                      ratings.isLoading ||
                      Boolean(ratings.error)
                    }
                    value={draft.rating}
                    onChange={(e) => changeDraft('rating', e.target.value)}
                  >
                    <option value="">{t('ladder:anyRating')}</option>
                    {ratings.data?.map((value) => (
                      <option key={value} value={value}>
                        {value || t('ladder:noRating')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={sidebarStyles.section}>
                <label className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.difficulty')}
                  </span>
                  <select
                    className={sidebarStyles.inputText}
                    disabled={
                      !draft.division ||
                      difficulties.isLoading ||
                      Boolean(difficulties.error)
                    }
                    value={draft.difficulty}
                    onChange={(e) => changeDraft('difficulty', e.target.value)}
                  >
                    <option value="">{t('ladder:anyDifficulty')}</option>
                    {difficulties.data?.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              </div>
              {preferencesReady && firstPage && draftMatchesApplied && (
                <div className={sidebarStyles.section}>
                  <div className={sidebarStyles.title}>
                    {t('problem:filters.tags')}
                  </div>
                  <CollapsibleGrid
                    items={firstPage.availableTags.map((tag) => tag.name)}
                    columns={2}
                    className={sidebarStyles.tagGrid}
                    renderItem={(name) => {
                      const tag = firstPage.availableTags.find(
                        (value) => value.name === name,
                      );
                      const label = `${name} (${tag?.priority ?? ''})`;
                      return (
                        <label
                          key={name}
                          className={sidebarStyles.gridItem}
                          title={label}
                        >
                          <input
                            type="checkbox"
                            checked={draft.tags.includes(name)}
                            onChange={() => toggleTag(name)}
                          />
                          <span>{label}</span>
                        </label>
                      );
                    }}
                    expandLabel={t('problem:filters.showAll')}
                    collapseLabel={t('problem:filters.collapse')}
                  />
                </div>
              )}
            </fieldset>
            <div className={sidebarStyles.applyWrapper}>
              <button
                type="button"
                className={sidebarStyles.applyBtn}
                disabled={!preferencesReady}
                onClick={applyFilters}
              >
                {t('problem:filters.apply')}
              </button>
              <button
                type="button"
                className={sidebarStyles.resetBtn}
                disabled={!preferencesReady}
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
          <h1>{t('header:ladder')}</h1>
          {owner &&
            (progress.error ||
              (progress.data?.success === false && !progress.data.skipped)) && (
              <p role="alert">
                {t('problem:progress.syncFailed')}{' '}
                <button
                  className="underline"
                  onClick={() => void progress.mutate()}
                >
                  {t('problem:progress.retry')}
                </button>
              </p>
            )}
          {(levels.error ||
            ratings.error ||
            difficulties.error ||
            ladder.error) && (
            <p role="alert">
              {t('ladder:error')}{' '}
              <button
                className="underline"
                onClick={() =>
                  void (levels.error
                    ? levels.mutate()
                    : ratings.error
                      ? ratings.mutate()
                      : difficulties.error
                        ? difficulties.mutate()
                        : ladder.mutate())
                }
              >
                {t('problem:progress.retry')}
              </button>
            </p>
          )}
          {(!preferencesReady ||
            levels.isLoading ||
            ratings.isLoading ||
            difficulties.isLoading ||
            ladder.isLoading) && <p role="status">{t('ladder:loading')}</p>}
          {levels.data?.length === 0 && <p>{t('ladder:noLevels')}</p>}
          {Boolean(levels.data?.length) && !division && (
            <div className="text-center py-10">{t('ladder:noData')}</div>
          )}
          {preferencesReady && firstPage && (
            <>
              <p className={styles.stats}>
                <a
                  className="actionButton"
                  href={participantReportUrl(selection)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('ladder:statistics')}
                </a>
              </p>
              {groups.length === 0 && <p>{t('ladder:empty')}</p>}
              {groups.map((group, index) => (
                <ProblemGroup
                  key={owner + ':' + selection + JSON.stringify(group.tags)}
                  group={group}
                  selection={selection}
                  index={index}
                  owner={owner}
                  progressRevision={progressRevision}
                />
              ))}
              {groups.length < (firstPage.totalGroups || 0) && (
                <button
                  className={styles.loadMore}
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void ladder.setSize(ladder.size + 1)}
                >
                  {loadingMore ? t('ladder:loading') : t('ladder:loadMore')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function ProblemGroup({
  group,
  selection,
  index,
  owner,
  progressRevision,
}: {
  group: Ladder['groups'][number];
  selection: string;
  index: number;
  owner: string | null;
  progressRevision: string | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = new URLSearchParams(selection);
  query.set('groupOffset', String(index));
  query.set('groupLimit', '1');
  query.set('includeProblems', 'true');
  const { data, error, isLoading, mutate } = useSWR(
    open ? ([ladderApi + '?' + query, owner, progressRevision] as const) : null,
    fetchAccountLadder,
  );
  const branch = data?.groups[0] ?? group;
  const solvedCount = owner ? branch.solvedCount : 0;
  const failedCount = owner ? branch.failedCount : 0;
  const completed =
    branch.problemCount > 0 && solvedCount === branch.problemCount;
  return (
    <details
      className={styles.group}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        className={
          completed
            ? progressStyles.solved
            : failedCount > 0
              ? progressStyles.failed
              : undefined
        }
      >
        {group.tags.join(' + ') || t('ladder:noTags')} ({group.problemCount})
        {owner && (
          <span className={styles.completion}>
            {' · '}
            {t('ladder:completed', {
              count: solvedCount,
              total: branch.problemCount,
            })}
            {completed && ' ✓'}
            {failedCount > 0 && (
              <> · {t('ladder:failedCount', { count: failedCount })}</>
            )}
          </span>
        )}
      </summary>
      {open && (
        <>
          <p className={styles.stats}>
            <a
              className="actionButton"
              href={participantReportUrl(selection, group.tags)}
              target="_blank"
              rel="noreferrer"
            >
              {t('ladder:branchStatistics')}
            </a>
          </p>
          {isLoading && <p role="status">{t('ladder:loading')}</p>}
          {error && (
            <p role="alert">
              {t('ladder:error')}{' '}
              <button className="underline" onClick={() => void mutate()}>
                {t('problem:progress.retry')}
              </button>
            </p>
          )}
          {data && (
            <table>
              <thead>
                <tr>
                  <th>{t('problem:tableHeaders.name')}</th>
                  <th>{t('problem:tableHeaders.rating')}</th>
                  <th>{t('problem:tableHeaders.solvedCount')}</th>
                </tr>
              </thead>
              <tbody>
                {(data?.groups[0]?.problems || []).map((problem) => (
                  <tr
                    key={problem.contestId + '/' + problem.index}
                    className={
                      owner && problem.isSolved
                        ? progressStyles.solved
                        : owner && problem.status === 'failed'
                          ? progressStyles.failed
                          : undefined
                    }
                  >
                    <td>
                      <a
                        href={problemUrl(problem)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {problem.contestId}
                        {problem.index} · {problem.name}
                        {owner && problem.isSolved && (
                          <span
                            title={t('problem:progress.solved')}
                            aria-label={t('problem:progress.solved')}
                          >
                            {' '}
                            ✓
                          </span>
                        )}
                        {owner &&
                          !problem.isSolved &&
                          problem.status === 'failed' && (
                            <span
                              title={t('problem:progress.failed')}
                              aria-label={t('problem:progress.failed')}
                            >
                              {' '}
                              ✗
                            </span>
                          )}
                      </a>
                    </td>
                    <td>{problem.rating || '—'}</td>
                    <td>{problem.solvedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </details>
  );
}
