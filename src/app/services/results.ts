import i18next from 'i18next';
export type Division = 'ALL' | 'Div1' | 'Div2' | 'Div3' | 'Div4';
export type ParticipantType =
  'CONTESTANT' | 'VIRTUAL' | 'OUT_OF_COMPETITION' | 'PRACTICE';

export interface ParticipantResult {
  handle: string;
  name: string;
  rating: number;
  solvedCount: number;
  ratedProblemCount: number;
  averageProblemRating: number;
}

export interface SummaryCell {
  participantType: ParticipantType;
  division: Division;
  solvedCount: number;
  participantCount: number;
}

export async function loadResults<T>(
  endpoint: string,
  params: string,
  signal: AbortSignal,
): Promise<T[]> {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}/api/submissions/${endpoint}?${params}`,
    {
      signal,
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const validation = body?.errors
      ? Object.values(body.errors).flat().join(' ')
      : null;
    throw new Error(
      body?.message ||
        validation ||
        i18next.t('errors:resultsLoadFailed', { status: response.status }),
    );
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data))
    throw new Error(i18next.t('errors:resultsInvalidFormat'));
  return data as T[];
}

export interface UserDivisionMatrix {
  handle: string;
  name: string;
  rating: number;
  all: number;
  div1: number;
  div2: number;
  div3: number;
  div4: number;
}
export interface UserTypeMatrix {
  handle: string;
  name: string;
  rating: number;
  contestant: number;
  virtual: number;
  outOfCompetition: number;
  practice: number;
  total: number;
}

export interface TaskDetail {
  handle: string;
  index: string;
  contestId: number;
  problemRating: number | null;
  problemName?: string | null;
}

export interface TagMatrixRow {
  handle: string;
  name: string;
  rating: number;
  tag: string;
  count: number;
}

export interface TagTaskDetail {
  index: string;
  contestId: number;
  problemRating: number | null;
  problemName?: string | null;
}

export interface ResultsStandingsTask {
  contestId: number;
  index: string;
  problemName?: string | null;
}
export interface ResultsStandingsCell {
  value: string;
  status: 'solved' | 'attempted' | 'empty';
  attempts: number;
}
export interface ResultsStandingsRow {
  place: number;
  handle: string;
  name: string;
  rating: number;
  grade: number;
  solvedCount: number;
  totalAttempts: number;
  results: ResultsStandingsCell[];
}
export interface ResultsStandings {
  tasks: ResultsStandingsTask[];
  rows: ResultsStandingsRow[];
}

export async function loadResultsObject<T>(
  endpoint: string,
  params: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}/api/submissions/${endpoint}?${params}`,
    { signal },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const validation = body?.errors
      ? Object.values(body.errors).flat().join(' ')
      : null;
    throw new Error(
      body?.message ||
        validation ||
        i18next.t('errors:resultsLoadFailed', { status: response.status }),
    );
  }
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error(i18next.t('errors:resultsInvalidFormat'));
  return data as T;
}
