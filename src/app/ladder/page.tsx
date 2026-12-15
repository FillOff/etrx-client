'use client';

import { useEffect, useState } from 'react';
import useSWRInfinite from 'swr/infinite';
import Link from 'next/link';
import { useProblemPreferences } from '@/hooks/useProblemPreferences';
import { ladderPreferencesStore } from '../services/ladder-preferences';
import { useAuth } from '../components/auth-provider';
import { apiFetch } from '../services/auth';
import { syncProgress } from '../services/problems';
import { useTranslation } from 'react-i18next';
import useSWR from 'swr';
import {
  allDivisionsValue,
  divisionLabel,
  divisionOrder,
  fetchLadderData,
  Ladder,
  ladderApi,
  ladderDefaultDivision,
  ladderDefaultRating,
  LadderLevel,
  participantReportHref,
  problemUrl,
} from '../services/ladder';
import styles from './page.module.css';
import progressStyles from '../problem/progress.module.css';
import sidebarStyles from '../components/filter-sidebar.module.css';
import { CollapsibleGrid } from '../components/filter-sidebar';
import RatingMultiSelect from '../components/rating-multiselect';
import { useErrorToast } from '../components/toast';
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

function sameValues(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}


export default function LadderPage() {
  const { t, i18n } = useTranslation();
  const { authenticated, handle, userId, loading: authLoading } = useAuth();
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
    authenticated ? userId : null,
    authLoading,
    ladderPreferencesStore,
  );
  const division = params.get('division') || '';
  const difficulty = params.get('difficulty') || '';
  const selectedTags = params.getAll('tags');
  const selectedRatings = params.getAll('rating').filter(Boolean);
  const selectedTagsKey = selectedTags.join('\n');
  const selectedRatingsKey = selectedRatings.join('\n');
  const [isFiltersCollapsed, setIsFiltersCollapsed, filterShellClassName] =
    useFilterPanelCollapsed('ladder');
  const [showTags, setShowTags] = useState(false);
  const [startOffset, setStartOffset] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [draft, setDraft] = useState({
    division,
    rating: selectedRatings,
    difficulty,
    tags: selectedTags,
  });
  useEffect(() => {
    setDraft({
      division,
      rating: selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
      difficulty,
      tags: selectedTagsKey ? selectedTagsKey.split('\n') : [],
    });
  }, [division, selectedRatingsKey, difficulty, selectedTagsKey]);

  // Guests and users without saved ladder preferences start at division 4 / rating 800.
  useEffect(() => {
    if (!preferencesReady || division) return;
    setQueryParams({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: null,
      tags: null,
    });
  }, [preferencesReady, division, setQueryParams]);

  const ratingQuery = new URLSearchParams({ division: draft.division });
  const ratings = useSWR(
    preferencesReady && draft.division
      ? ladderApi + '/ratings?' + ratingQuery
      : null,
    fetchLadderData<number[]>,
  );
  useEffect(() => {
    if (!preferencesReady || !ratings.data) return;
    const invalid = draft.rating.some(
      (value) => !ratings.data!.includes(Number(value)),
    );
    if (!invalid) return;
    const valid = draft.rating.filter((value) =>
      ratings.data!.includes(Number(value)),
    );
    setDraft((current) => ({ ...current, rating: valid }));
    if (
      draft.division === division &&
      sameValues(
        draft.rating,
        selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
      )
    )
      setQueryParams({ rating: valid.length > 0 ? valid : null });
  }, [
    preferencesReady,
    ratings.data,
    draft.rating,
    draft.division,
    division,
    selectedRatingsKey,
    setQueryParams,
  ]);
  const levels = useSWR(ladderApi + '/levels', fetchLadderData<LadderLevel[]>);
  const difficultyQuery = new URLSearchParams({ division: draft.division });
  for (const rating of draft.rating) difficultyQuery.append('rating', rating);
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
      setDraft((current) => ({ ...current, difficulty: '' }));
      if (
        draft.division === division &&
        sameValues(
          draft.rating,
          selectedRatingsKey ? selectedRatingsKey.split('\n') : [],
        ) &&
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
    selectedRatingsKey,
    difficulty,
    setQueryParams,
  ]);
  const query = new URLSearchParams(params.toString());
  query.set('lang', i18n.language || 'ru');
  const selection = query.toString();
  useEffect(() => {
    setStartOffset(0);
    setShowAll(false);
  }, [selection, owner]);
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
      pageQuery.set('groupOffset', String(startOffset + page * 8));
      pageQuery.set('groupLimit', '8');
      pageQuery.set('includeProblems', 'false');
      return [ladderApi + '?' + pageQuery, owner, progressRevision] as const;
    },
    fetchAccountLadder,
    { revalidateFirstPage: false, persistSize: false },
  );
  const defaulting = preferencesReady && !division;
  const firstPage = ladder.data?.[0];
  const groups = ladder.data?.flatMap((page) => page.groups) || [];
  const totalGroups = firstPage?.totalGroups ?? 0;
  const allQuery = new URLSearchParams(selection);
  allQuery.set('groupOffset', '0');
  allQuery.set('groupLimit', String(Math.min(Math.max(totalGroups, 1), 1_000_000)));
  allQuery.set('includeProblems', 'false');
  const all = useSWR(
    showAll && firstPage
      ? ([ladderApi + '?' + allQuery, owner, progressRevision] as const)
      : null,
    fetchAccountLadder,
  );
  const visibleGroups = showAll ? all.data?.groups ?? [] : groups;
  const visibleStartOffset = showAll ? 0 : startOffset;
  const loadingMore =
    ladder.isValidating ||
    Boolean(ladder.data && !ladder.data[ladder.size - 1]);
  const nextWindowOffset = startOffset + groups.length;
  const hasMoreGroups = nextWindowOffset < totalGroups;
  const canLoadAll = totalGroups > groups.length || startOffset > 0;
  const allLoading = showAll && !all.data && !all.error;
  const knownDivisions = new Set(levels.data?.map((level) => level.division));
  const divisionOptions = [
    ...divisionOrder.filter(
      (value) => value === allDivisionsValue || knownDivisions.has(value),
    ),
    ...[...knownDivisions].filter((value) => !divisionOrder.includes(value)),
  ];

  const draftMatchesApplied =
    draft.division === division &&
    draft.difficulty === difficulty &&
    sameValues(draft.rating, selectedRatings);

  function changeDivision(value: string) {
    setDraft((current) => ({
      ...current,
      division: value,
      rating: [],
      difficulty: '',
      tags: current.tags,
    }));
  }

  function changeRating(value: string[]) {
    setDraft((current) => ({ ...current, rating: value }));
  }

  function changeDifficulty(value: string) {
    setDraft((current) => ({ ...current, difficulty: value }));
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
      division: draft.division || ladderDefaultDivision,
      rating: draft.rating.length > 0 ? draft.rating : null,
      difficulty: draft.difficulty || null,
      tags: draft.tags.length > 0 ? draft.tags : null,
    });
  }

  function resetFilters() {
    setDraft({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: '',
      tags: [],
    });
    setShowTags(false);
    setQueryParams({
      division: ladderDefaultDivision,
      rating: [String(ladderDefaultRating)],
      difficulty: null,
      tags: null,
    });
  }

  function loadNextWindow() {
    const nextOffset = startOffset + groups.length;
    if (nextOffset >= totalGroups) return;
    setShowAll(false);
    setStartOffset(nextOffset);
    ladder.setSize(1);
  }

  function loadPreviousWindow() {
    if (startOffset === 0) return;
    setShowAll(false);
    setStartOffset(Math.max(0, startOffset - 8));
    ladder.setSize(1);
  }

  function loadFirstWindow() {
    setShowAll(false);
    setStartOffset(0);
    ladder.setSize(1);
  }

  function loadAllGroups() {
    if (!firstPage) return;
    setShowAll(true);
  }

  const progressFailed =
    owner && progress.data?.success === false && !progress.data.skipped
      ? progress.data
      : null;
  useErrorToast(owner ? (progress.error ?? progressFailed) : null, {
    message: t('problem:progress.syncFailed'),
    action: {
      label: t('problem:progress.retry'),
      onClick: () => void progress.mutate(),
    },
  });
  useErrorToast(
    levels.error ??
      ratings.error ??
      difficulties.error ??
      ladder.error ??
      all.error,
    {
      message: t('ladder:error'),
      action: {
        label: t('problem:progress.retry'),
        onClick: () =>
          void (levels.error
            ? levels.mutate()
            : ratings.error
              ? ratings.mutate()
              : difficulties.error
                ? difficulties.mutate()
                : all.error
                  ? all.mutate()
                  : ladder.mutate()),
      },
    },
  );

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
                    onChange={(e) => changeDivision(e.target.value)}
                  >
                    {divisionOptions.map((value) => (
                      <option key={value} value={value}>
                        {divisionLabel(
                          value,
                          t('ladder:allDivisions'),
                          t('ladder:noDivision'),
                        )}
                      </option>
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
                <div className={styles.field}>
                  <span className={sidebarStyles.title}>
                    {t('problem:tableHeaders.rating')}
                  </span>
                  <RatingMultiSelect
                    options={ratings.data || []}
                    value={draft.rating}
                    onChange={changeRating}
                    disabled={
                      !draft.division ||
                      ratings.isLoading ||
                      Boolean(ratings.error)
                    }
                    anyLabel={t('ladder:anyRating')}
                    noRatingLabel={t('ladder:noRating')}
                  />
                </div>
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
                    onChange={(e) => changeDifficulty(e.target.value)}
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
                  <button
                    type="button"
                    className={styles.tagsToggle}
                    aria-expanded={showTags}
                    onClick={() => setShowTags((current) => !current)}
                  >
                    <span>
                      {showTags
                        ? t('ladder:hideTags')
                        : t('ladder:showTags')}
                    </span>
                    {draft.tags.length > 0 && (
                      <span className={styles.tagsCount}>
                        {draft.tags.length}
                      </span>
                    )}
                  </button>
                  {showTags && (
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
                  )}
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
          {(!preferencesReady ||
            defaulting ||
            levels.isLoading ||
            ladder.isLoading ||
            allLoading) && <p role="status">{t('ladder:loading')}</p>}
          {levels.data?.length === 0 && <p>{t('ladder:noLevels')}</p>}
          {Boolean(levels.data?.length) && !division && !defaulting && (
            <div className="text-center py-10">{t('ladder:noData')}</div>
          )}
          {preferencesReady && firstPage && (
            <>
              <p className={styles.stats}>
                <Link
                  className="actionButton"
                  href={participantReportHref(selection)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('ladder:statistics')}
                </Link>
              </p>
              {!showAll && groups.length === 0 && !loadingMore && (
                <p>{t('ladder:empty')}</p>
              )}
              {visibleGroups.length > 0 && (
                <section className={styles.topicsBox}>
                  <h2 className={styles.topicsTitle}>
                    {t('ladder:topicsTitle')}
                  </h2>
                  <ul className={styles.topicsList}>
                    {visibleGroups.map((group) => (
                      <li
                        key={visibleStartOffset + JSON.stringify(group.tags)}
                        className={styles.topicItem}
                        title={t('ladder:topicTasksHint', {
                          count: group.problemCount,
                        })}
                      >
                        {group.tags.join(' + ') || t('ladder:noTags')}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {visibleGroups.map((group, index) => (
                <ProblemGroup
                  key={
                    owner +
                    ':' +
                    selection +
                    JSON.stringify(group.tags)
                  }
                  group={group}
                  selection={selection}
                  groupOffset={visibleStartOffset + index}
                  owner={owner}
                  progressRevision={progressRevision}
                />
              ))}
              {totalGroups > 8 && (
                <div className={styles.loadControls}>
                  <button
                    className={styles.loadMore}
                    type="button"
                    disabled={startOffset === 0 && !showAll}
                    onClick={loadFirstWindow}
                  >
                    {t('ladder:loadFirstEight')}
                  </button>
                  <button
                    className={styles.loadMore}
                    type="button"
                    disabled={startOffset === 0}
                    onClick={loadPreviousWindow}
                  >
                    {t('ladder:loadPreviousEight')}
                  </button>
                  {!showAll && hasMoreGroups && (
                    <>
                      <button
                        className={styles.loadMore}
                        type="button"
                        disabled={loadingMore}
                        onClick={() => void ladder.setSize(ladder.size + 1)}
                      >
                        {loadingMore
                          ? t('ladder:loading')
                          : t('ladder:loadMore')}
                      </button>
                      <button
                        className={styles.loadMore}
                        type="button"
                        disabled={loadingMore}
                        onClick={loadNextWindow}
                      >
                        {t('ladder:loadNextEight')}
                      </button>
                    </>
                  )}
                  {!showAll && canLoadAll && (
                    <button
                      className={styles.loadMore}
                      type="button"
                      onClick={loadAllGroups}
                    >
                      {t('ladder:loadAll')}
                    </button>
                  )}
                </div>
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
  groupOffset,
  owner,
  progressRevision,
}: {
  group: Ladder['groups'][number];
  selection: string;
  groupOffset: number;
  owner: string | null;
  progressRevision: string | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const query = new URLSearchParams(selection);
  query.set('groupOffset', String(groupOffset));
  query.set('groupLimit', '1');
  query.set('includeProblems', 'true');
  const { data, error, isLoading, mutate } = useSWR(
    open ? ([ladderApi + '?' + query, owner, progressRevision] as const) : null,
    fetchAccountLadder,
  );
  useErrorToast(error, {
    message: t('ladder:error'),
    action: {
      label: t('problem:progress.retry'),
      onClick: () => void mutate(),
    },
  });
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
            <Link
              className="actionButton"
              href={participantReportHref(selection, group.tags)}
              target="_blank"
              rel="noreferrer"
            >
              {t('ladder:branchStatistics')}
            </Link>
          </p>
          {isLoading && <p role="status">{t('ladder:loading')}</p>}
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
