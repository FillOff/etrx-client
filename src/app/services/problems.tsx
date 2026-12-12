'use client';

import { tr } from '@/libs/tr';

import { GetProblemsArgs } from '../models/GetProblemsArgs';
import { apiFetch } from './auth';

function buildParams(args: Partial<GetProblemsArgs>): URLSearchParams {
  const params = new URLSearchParams();

  if (args['Pagination.Page'])
    params.append('Pagination.Page', args['Pagination.Page'].toString());
  if (args['Pagination.PageSize'])
    params.append(
      'Pagination.PageSize',
      args['Pagination.PageSize'].toString(),
    );

  args['Filters.AvailableTags']?.forEach((tag) =>
    params.append('Filters.AvailableTags', tag),
  );
  args['Filters.AvailableIndexes']?.forEach((idx) =>
    params.append('Filters.AvailableIndexes', idx),
  );
  args['Filters.AvailableDivisions']?.forEach((div) =>
    params.append('Filters.AvailableDivisions', div),
  );
  args['Filters.AvailableRanks']?.forEach((rank) =>
    params.append('Filters.AvailableRanks', rank),
  );

  const numFilters: (keyof GetProblemsArgs)[] = [
    'Filters.MinRating',
    'Filters.MaxRating',
    'Filters.MinPoints',
    'Filters.MaxPoints',
    'Filters.MinSolved',
    'Filters.MaxSolved',
    'Filters.MinDifficulty',
    'Filters.MaxDifficulty',
  ];

  numFilters.forEach((key) => {
    if (args[key] !== undefined && args[key] !== null) {
      params.append(key, args[key]!.toString());
    }
  });

  if (args['Sorting.SortField'])
    params.append('Sorting.SortField', args['Sorting.SortField']);
  if (args['Sorting.SortOrder'])
    params.append('Sorting.SortOrder', args['Sorting.SortOrder']);

  if (args.ProblemName) params.append('ProblemName', args.ProblemName);
  if (args.IsOnly !== undefined)
    params.append('IsOnly', args.IsOnly.toString());
  params.append('Lang', args.Lang || 'ru');
  args.Statuses?.forEach((status) => params.append('Statuses', status));
  if (args.HideSolved) params.append('HideSolved', 'true');

  return params;
}

export async function getProblems(args: GetProblemsArgs, signal?: AbortSignal) {
  const params = buildParams(args);
  return apiFetch(`/api/problems?${params.toString()}`, {
    signal,
    redirect: 'error',
  });
}

export async function getFilters(
  args: Partial<GetProblemsArgs> = {},
  signal?: AbortSignal,
) {
  const params = buildParams(args);
  return apiFetch(`/api/problems/filters?${params.toString()}`, {
    signal,
    redirect: 'error',
  });
}

export interface ProgressSyncResult {
  success: boolean;
  lastSuccessAt: string | null;
  message: string | null;
  skipped: boolean;
}

export async function syncProgress(
  signal?: AbortSignal,
): Promise<ProgressSyncResult> {
  const response = await apiFetch('/api/problems/progress/synchronizations', {
    method: 'POST',
    signal,
  });
  if (!response.ok)
    throw new Error(
      tr(
        `Ошибка синхронизации: ${response.status}`,
        `Sync failed: ${response.status}`,
      ),
    );
  return response.json();
}

export async function setProblemDeferred(
  contestId: number,
  index: string,
  deferred: boolean,
  expectedHandle: string,
) {
  const response = await apiFetch(
    `/api/problems/progress/${contestId}/${encodeURIComponent(index)}/deferral`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deferred, expectedHandle }),
    },
  );
  if (!response.ok)
    throw new Error(
      tr(
        `Не удалось сохранить отметку: ${response.status}`,
        `Could not save the mark: ${response.status}`,
      ),
    );
}
