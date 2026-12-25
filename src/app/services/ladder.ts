export interface LadderLevel {
  division: string;
  difficulty: number;
}

export interface LadderProblem {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  solvedCount: number;
  gym: boolean;
  source: string;
  isSolved: boolean;
  status: 'none' | 'solved' | 'failed' | 'deferred';
}

export interface Ladder {
  availableTags: { name: string; priority: number }[];
  groups: {
    tags: string[];
    problems: LadderProblem[];
    problemCount: number;
    solvedCount: number;
    failedCount: number;
  }[];
  totalGroups: number;
}

export interface LadderReportTask {
  contestId: number;
  index: string;
  name: string;
  rating: number;
  gym: boolean;
  source: string;
}

export interface LadderReportRow {
  handle: string;
  firstName: string;
  lastName: string;
  grade: number;
  rating: number;
  solvedCount: number;
  failedCount: number;
  totalAttempts: number;
  cells: ('none' | 'solved' | 'failed' | 'deferred')[];
  attemptCounts: number[];
  solvedSubmissionIds?: (number | string | null)[];
  failedSubmissionIds?: (number | string | null)[];
}

export interface LadderReport {
  division: string;
  rating: number[];
  difficulty: number | null;
  tags: string[];
  exactTags: boolean;
  lang: string;
  totalTasks: number;
  availableTags: { name: string; priority: number }[];
  tasks: LadderReportTask[];
  rows: LadderReportRow[];
}

export const ladderApi = `${process.env.NEXT_PUBLIC_API_URL}/api/ladder`;
export const ladderDefaultDivision = 'Div4';
export const ladderDefaultRating = 800;
export const allDivisionsValue = 'ALL';

export const divisionOrder = ['Div4', 'Div3', 'Div2', 'Div1', '-', allDivisionsValue];

export function divisionLabel(
  value: string,
  allLabel: string,
  noDivisionLabel: string,
) {
  if (value === allDivisionsValue) return allLabel;
  if (value === '-') return noDivisionLabel;
  if (/^Div\d+$/i.test(value)) return value.slice(3);
  return value;
}

export function participantReportHref(selection: string, branchTags?: string[]) {
  const query = new URLSearchParams(selection);
  for (const key of [
    'groupOffset',
    'groupLimit',
    'includeProblems',
    'exactTags',
  ])
    query.delete(key);
  if (branchTags !== undefined) {
    query.delete('tags');
    for (const tag of branchTags) query.append('tags', tag);
    query.set('exactTags', 'true');
  } else if (query.getAll('tags').length === 0) {
    query.append('tags', 'implementation');
  }
  return `/ladder/report?${query}`;
}

export function formatRatingSelection(
  values: number[],
  noRatingLabel: string,
): string {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  if (sorted[0] === 0) {
    parts.push(noRatingLabel);
    index = 1;
  }
  while (index < sorted.length) {
    let end = index;
    while (
      end + 1 < sorted.length &&
      sorted[end + 1] === sorted[end] + 100
    )
      end++;
    parts.push(
      end > index
        ? `${sorted[index]}–${sorted[end]}`
        : String(sorted[index]),
    );
    index = end + 1;
  }
  return parts.join(', ');
}

export async function fetchLadderData<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export function problemUrl(problem: {
  contestId: number;
  index: string;
  gym: boolean;
  source: string;
}) {
  const index = encodeURIComponent(problem.index);
  if (problem.source === 'IOI')
    return `https://ioi.contest.codeforces.com/group/32KGsXgiKA/contest/${problem.contestId}/problem/${index}`;
  if (problem.gym)
    return `https://codeforces.com/gym/${problem.contestId}/problem/${index}`;
  return `https://codeforces.com/problemset/problem/${problem.contestId}/${index}`;
}

export function submissionUrl(
  problem: { contestId: number; gym: boolean; source: string },
  submissionId: number | string,
) {
  const id = encodeURIComponent(String(submissionId));
  if (problem.source === 'IOI')
    return `https://ioi.contest.codeforces.com/group/32KGsXgiKA/contest/${problem.contestId}/submission/${id}`;
  if (problem.gym)
    return `https://codeforces.com/gym/${problem.contestId}/submission/${id}`;
  return `https://codeforces.com/contest/${problem.contestId}/submission/${id}`;
}

export function solutionViewerHref(
  problem: { contestId: number; gym?: boolean; source?: string },
  submissionId: number | string,
  participant?: { handle?: string; name?: string },
) {
  const query = new URLSearchParams({
    contestId: String(problem.contestId),
    submissionId: String(submissionId),
  });
  if (problem.gym) query.set('gym', 'true');
  if (problem.source) query.set('source', problem.source);
  const handle = participant?.handle?.trim();
  const name = participant?.name?.trim();
  if (handle) query.set('handle', handle);
  if (name) query.set('name', name);
  return `/solution?${query.toString()}`;
}

export function participantProtocolHref(handle: string, reportQuery: string) {
  return `/protocol/${encodeURIComponent(handle)}${
    reportQuery ? `?${reportQuery}` : ''
  }`;
}
