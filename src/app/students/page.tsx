'use client';

import { useTranslation } from 'react-i18next';
import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useIsClient } from '@/hooks/useIsClient';
import { usePageFilters } from '@/hooks/usePageFilters';
import { toast } from '../components/toast';
import {
  createUser,
  deleteUser,
  getUsers,
  GetUsersArgs,
} from '@/app/services/users';
import GizmoSpinner from '@/app/components/gizmo-spinner';
import { Table } from '@/app/components/Table';
import { NewUser, User, UserForTable } from '@/app/models/User';
import { dlReportUrl } from '@/app/constants/dl';
import { authLimits, handlePattern } from '@/app/constants/auth-limits';
import { useAuth } from '../components/auth-provider';
import { Column, SortOrder } from '../models/TableTypes';
import { ratingContent, ratingStyle } from '@/libs/rating';

const DEFAULT_SORT_FIELD: keyof User = 'lastName';
const DEFAULT_SORT_ORDER: SortOrder = 'asc';

const fieldLimits: Partial<
  Record<keyof NewUser, React.InputHTMLAttributes<HTMLInputElement>>
> = {
  handle: {
    minLength: authLimits.minHandleLength,
    maxLength: authLimits.maxHandleLength,
    pattern: handlePattern,
  },
  firstName: { maxLength: authLimits.maxNameLength },
  lastName: { maxLength: authLimits.maxNameLength },
  grade: { type: 'number', min: 0, max: 12 },
};

function StudentsClientPage() {
  const { t } = useTranslation('user');
  const { isAdmin, handle: currentHandle } = useAuth();
  const isClient = useIsClient();

  const {
    searchParams,
    setQueryParams,
    ready: filtersReady,
  } = usePageFilters('users', ['sortField', 'sortOrder']);

  const sortField = useMemo(
    () => (searchParams.get('sortField') as keyof User) || DEFAULT_SORT_FIELD,
    [searchParams],
  );
  const sortOrder = useMemo(
    () => (searchParams.get('sortOrder') as SortOrder) || DEFAULT_SORT_ORDER,
    [searchParams],
  );

  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [newUser, setNewUser] = useState<NewUser>({
    handle: '',
    firstName: '',
    lastName: '',
    organization: '',
    city: '',
    grade: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const args = new GetUsersArgs(null, null, sortField, sortOrder === 'asc');

    try {
      const response = await getUsers(args);
      if (!response.ok) {
        throw new Error(t('common:error', { statusCode: response.status }));
      }
      const data = await response.json();
      setUsers(data.users || []);
    } catch (err) {
      setError(err as Error);
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  }, [sortField, sortOrder, t]);

  useEffect(() => {
    if (isClient && filtersReady) {
      fetchData();
    }
  }, [isClient, filtersReady, fetchData]);

  const updateNewUser = (field: keyof NewUser, value: string) => {
    setNewUser((current) => ({ ...current, [field]: value }));
  };

  const handleAddUser = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) return;
    setIsSubmitting(true);
    try {
      const response = await createUser(newUser);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      toast.success(t('user:actions.added', { handle: newUser.handle }));
      setNewUser({
        handle: '',
        firstName: '',
        lastName: '',
        organization: '',
        city: '',
        grade: '',
      });
      setIsAddMenuOpen(false);
      await fetchData();
    } catch (err) {
      toast.error(
        t('errors:userAddFailed', { message: (err as Error).message }),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = useCallback(
    async (handle: string) => {
      if (!isAdmin) return;
      if (!window.confirm(t('user:actions.deleteConfirm', { handle }))) return;
      try {
        const response = await deleteUser(handle);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        toast.success(t('user:actions.deleted', { handle }));
        await fetchData();
      } catch (err) {
        toast.error(
          t('errors:userDeleteFailed', { message: (err as Error).message }),
        );
      }
    },
    [fetchData, isAdmin, t],
  );

  const handleSortChange = (newSortField: keyof UserForTable) => {
    const effectiveSortField = newSortField as keyof User;
    const newSortOrder =
      sortField === effectiveSortField && sortOrder === 'asc' ? 'desc' : 'asc';

    setQueryParams({
      sortField: effectiveSortField,
      sortOrder: newSortOrder,
    });
  };

  const columns: Column<UserForTable>[] = useMemo(
    () => [
      {
        key: 'handle',
        header: t('user:tableHeaders.handle'),
        accessor: 'handle',
        render: (user) => (
          <span
            style={ratingStyle(user.rating)}
            title={user.rating ? `${user.handle} · ${user.rating}` : user.handle}
          >
            {ratingContent(user.handle, user.rating)}
          </span>
        ),
      },
      {
        key: 'lastName',
        header: t('user:tableHeaders.lastName'),
        accessor: 'lastName',
        render: (user) => (
          <span style={ratingStyle(user.rating)}>
            {ratingContent(user.lastName, user.rating)}
          </span>
        ),
      },
      {
        key: 'firstName',
        header: t('user:tableHeaders.firstName'),
        accessor: 'firstName',
        render: (user) => (
          <span style={ratingStyle(user.rating)}>
            {ratingContent(user.firstName, user.rating)}
          </span>
        ),
      },
      {
        key: 'rating',
        header: t('user:tableHeaders.rating'),
        accessor: 'rating',
        render: (user) =>
          user.rating > 0 ? (
            <span style={ratingStyle(user.rating)}>{user.rating}</span>
          ) : (
            '-'
          ),
      },
      {
        key: 'dlId',
        header: t('user:tableHeaders.dlId'),
        accessor: 'dlId',
        render: (user) => user.dlId ?? '-',
      },
      {
        key: 'organization',
        header: t('user:tableHeaders.organization'),
        accessor: 'organization',
      },
      { key: 'city', header: t('user:tableHeaders.city'), accessor: 'city' },
      { key: 'grade', header: t('user:tableHeaders.grade'), accessor: 'grade' },
      {
        key: 'actions',
        header: '',
        accessor: 'handle',
        isSortable: false,
        render: (user) =>
          user.handle.toLowerCase() === currentHandle?.toLowerCase() ? null : (
            <div className="flex justify-center">
              <button
                type="button"
                className="rounded border border-red-500 px-2 py-1 text-red-500 hover:bg-red-500 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation();
                  void handleDeleteUser(user.handle);
                }}
              >
                {t('user:actions.delete')}
              </button>
            </div>
          ),
      },
    ],
    [t, handleDeleteUser, currentHandle],
  );

  const tableData: UserForTable[] = users.map((user) => ({
    ...user,
    id: user.handle,
  }));

  if (!isClient) {
    return <GizmoSpinner />;
  }

  const open = (user: UserForTable) =>
    window.open(`https://codeforces.com/profile/${user.handle}`);
  const openDl = (user: UserForTable) => {
    if (user.dlId) window.open(dlReportUrl(user.dlId));
  };

  return (
    <>
      <h1 className="text-3xl w-full text-center font-bold my-5">
        {t('user:usersTableTitle')}
      </h1>
      {isAdmin && (
        <div className="mb-5 flex flex-col items-center gap-3">
          <button
            type="button"
            className="rounded bg-[var(--main)] px-4 py-2 font-bold text-[var(--main-white)]"
            onClick={() => {
              setIsAddMenuOpen((open) => !open);
            }}
            aria-expanded={isAddMenuOpen}
          >
            {t('user:actions.add')}
          </button>
          {isAddMenuOpen && (
            <form
              onSubmit={handleAddUser}
              className="grid w-full max-w-2xl grid-cols-1 gap-3 rounded-lg border border-[var(--background-shade1)] p-4 sm:grid-cols-2"
            >
              {(Object.keys(newUser) as Array<keyof NewUser>).map((field) => (
                <label key={field} className="flex flex-col gap-1">
                  <span>{t(`user:tableHeaders.${field}`)}</span>
                  <input
                    required
                    {...fieldLimits[field]}
                    className="rounded border border-[var(--background-shade1)] bg-[var(--background)] px-3 py-2"
                    value={newUser[field]}
                    onChange={(event) =>
                      updateNewUser(field, event.target.value)
                    }
                  />
                </label>
              ))}
              <div className="flex gap-3 justify-center sm:col-span-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded bg-[var(--main)] px-4 py-2 font-bold text-[var(--main-white)]"
                >
                  {isSubmitting
                    ? t('user:actions.saving')
                    : t('user:actions.save')}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  className="rounded border border-[var(--background-shade1)] px-4 py-2"
                  onClick={() =>
                    setNewUser({
                      handle: '',
                      firstName: '',
                      lastName: '',
                      organization: '',
                      city: '',
                      grade: '',
                    })
                  }
                >
                  {t('user:actions.clear')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <Table
        columns={columns.filter(
          (column) => isAdmin || column.key !== 'actions',
        )}
        data={tableData}
        isLoading={isLoading}
        error={error}

        sortField={sortField}
        sortOrder={sortOrder}
        onSortChange={handleSortChange}

        cellActions={{
          handle: open,
          dlId: openDl,
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<GizmoSpinner />}>
      <StudentsClientPage />
    </Suspense>
  );
}
