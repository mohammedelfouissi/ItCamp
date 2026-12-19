'use client';

import { X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Panel } from '@/components/account/account-panels';
import { useReauth } from '@/components/account/reauth';
import { Alert, Button, useErrorMessage } from '@/components/ui/form';
import { TableScroll } from '@/components/ui/table-scroll';
import { type ApiError, apiRequest } from '@/lib/client-api';

const BASIC_ROLES = ['learner', 'instructor', 'editor'] as const;
const ADMIN_ROLES = ['admin', 'super_admin'] as const;

interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  status: string;
  roles: string[];
  mfaEnabled: boolean;
  createdAt: string;
}

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

function useDate() {
  const format = useFormatter();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short', timeZone });
}

function AddRole({
  user,
  roles,
  onAdd,
}: {
  user: AdminUser;
  roles: readonly string[];
  onAdd: (role: string) => Promise<void>;
}) {
  const t = useTranslations('Admin');
  const tRoles = useTranslations('Account.roleNames');
  const id = useId();
  const available = roles.filter((role) => !user.roles.includes(role));
  if (available.length === 0) return null;
  return (
    <form
      method="post"
      className="mt-2 flex items-center gap-1"
      onSubmit={async (event) => {
        event.preventDefault();
        const role = new FormData(event.currentTarget).get('role');
        if (typeof role === 'string') await onAdd(role);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t('chooseRole', { email: user.email })}
      </label>
      <select
        id={id}
        name="role"
        className="rounded-md border border-border bg-surface px-2 py-1 text-xs"
      >
        {available.map((role) => (
          <option key={role} value={role}>
            {tRoles(role)}
          </option>
        ))}
      </select>
      <Button type="submit" variant="secondary" className="min-h-8 px-2 py-1 text-xs">
        {t('add')}
      </Button>
    </form>
  );
}

export function UsersPanel({
  currentUserId,
  canAssign,
  canUpdate,
  canAssignAdmin,
}: {
  currentUserId: string;
  canAssign: boolean;
  canUpdate: boolean;
  canAssignAdmin: boolean;
}) {
  const t = useTranslations('Admin');
  const tRoles = useTranslations('Account.roleNames');
  const message = useErrorMessage();
  const reauth = useReauth();
  const date = useDate();
  const [page, setPage] = useState<Page<AdminUser> | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const [version, setVersion] = useState(0);

  const fetchPage = (cursor?: string) => {
    const query = new URLSearchParams({ limit: '20' });
    if (cursor) query.set('cursor', cursor);
    return apiRequest<Page<AdminUser>>('GET', `/admin/users?${query.toString()}`);
  };

  useEffect(() => {
    let active = true;
    void fetchPage().then((result) => {
      if (!active) return;
      if (result.ok) setPage(result.data);
      else setError(result.error);
    });
    return () => {
      active = false;
    };
  }, [version]);

  const loadMore = async (cursor: string) => {
    const result = await fetchPage(cursor);
    if (!result.ok) return setError(result.error);
    setPage((previous) => ({
      items: [...(previous?.items ?? []), ...result.data.items],
      nextCursor: result.data.nextCursor,
    }));
  };

  const assignable = canAssignAdmin ? [...BASIC_ROLES, ...ADMIN_ROLES] : BASIC_ROLES;

  const change = async (method: 'POST' | 'DELETE', user: AdminUser, role: string) => {
    setError(null);
    const path =
      method === 'POST' ? `/admin/users/${user.id}/roles` : `/admin/users/${user.id}/roles/${role}`;
    await reauth.run(
      () => apiRequest(method, path, method === 'POST' ? { role } : undefined),
      (result) => {
        if (!result.ok) return setError(result.error);
        setVersion((v) => v + 1);
      },
    );
  };

  const setStatus = async (user: AdminUser) => {
    setError(null);
    const status = user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    if (status === 'SUSPENDED' && !window.confirm(t('suspendConfirm', { email: user.email })))
      return;
    await reauth.run(
      () => apiRequest('POST', `/admin/users/${user.id}/status`, { status }),
      (result) => {
        if (!result.ok) return setError(result.error);
        setVersion((v) => v + 1);
      },
    );
  };

  return (
    <Panel id="users-title" title={t('users')}>
      {error ? <Alert tone="error">{message(error)}</Alert> : null}
      {reauth.prompt}
      {page ? (
        <TableScroll label={t('users')}>
          <table className="w-full min-w-[40rem] text-start text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('email')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('name')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('status')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('roles')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('mfa')}
                </th>
                <th scope="col" className="py-2 text-start font-medium">
                  {t('createdAt')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {page.items.map((user) => {
                const editable = canAssign && user.id !== currentUserId;
                return (
                  <tr key={user.id} className="align-top">
                    <td className="py-2 pe-3">
                      <span dir="ltr">{user.email}</span>
                    </td>
                    <td className="py-2 pe-3">{user.displayName ?? '—'}</td>
                    <td className="py-2 pe-3">
                      {t.has(`statuses.${user.status}`)
                        ? t(`statuses.${user.status}`)
                        : user.status}
                      {canUpdate &&
                      user.id !== currentUserId &&
                      (canAssignAdmin ||
                        !user.roles.some((r) => (ADMIN_ROLES as readonly string[]).includes(r))) &&
                      (user.status === 'ACTIVE' || user.status === 'SUSPENDED') ? (
                        <Button
                          variant="secondary"
                          className="mt-2 min-h-8 px-2 py-1 text-xs"
                          aria-label={t(
                            user.status === 'ACTIVE' ? 'suspendUser' : 'reactivateUser',
                            {
                              email: user.email,
                            },
                          )}
                          onClick={() => void setStatus(user)}
                        >
                          {t(user.status === 'ACTIVE' ? 'suspend' : 'reactivate')}
                        </Button>
                      ) : null}
                    </td>
                    <td className="py-2 pe-3">
                      <ul className="flex flex-wrap gap-1">
                        {user.roles.map((role) => {
                          const removable =
                            editable &&
                            (canAssignAdmin || !(ADMIN_ROLES as readonly string[]).includes(role));
                          return (
                            <li
                              key={role}
                              className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs"
                            >
                              {tRoles.has(role) ? tRoles(role) : role}
                              {removable ? (
                                <button
                                  type="button"
                                  aria-label={t('removeRole', {
                                    role: tRoles.has(role) ? tRoles(role) : role,
                                    email: user.email,
                                  })}
                                  onClick={() => void change('DELETE', user, role)}
                                  className="rounded-full text-muted hover:text-error-text"
                                >
                                  <X aria-hidden="true" className="size-3" />
                                </button>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                      {editable ? (
                        <AddRole
                          user={user}
                          roles={assignable}
                          onAdd={(role) => change('POST', user, role)}
                        />
                      ) : null}
                    </td>
                    <td className="py-2 pe-3">{user.mfaEnabled ? t('yes') : t('no')}</td>
                    <td className="py-2">{date(user.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      ) : null}
      {page?.nextCursor ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => void loadMore(page.nextCursor ?? '')}
        >
          {t('more')}
        </Button>
      ) : null}
    </Panel>
  );
}

interface AuditItem {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
}

export function AuditPanel() {
  const t = useTranslations('Admin');
  const message = useErrorMessage();
  const date = useDate();
  const [page, setPage] = useState<Page<AuditItem> | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [chain, setChain] = useState<{
    valid: boolean;
    checked: number;
    brokenAtId?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiRequest<Page<AuditItem>>('GET', '/admin/audit-logs?limit=20').then((result) =>
      result.ok ? setPage(result.data) : setError(result.error),
    );
  }, []);

  return (
    <Panel id="audit-title" title={t('audit')}>
      {error ? <Alert tone="error">{message(error)}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            const result = await apiRequest<{
              valid: boolean;
              checked: number;
              brokenAtId?: string;
            }>('GET', '/admin/audit-logs/verify');
            setBusy(false);
            if (!result.ok) return setError(result.error);
            setChain(result.data);
          }}
        >
          {t('verifyChain')}
        </Button>
        {chain ? (
          <Alert tone={chain.valid ? 'success' : 'error'}>
            {chain.valid
              ? t('chainValid', { count: chain.checked })
              : t('chainBroken', { id: chain.brokenAtId ?? '?' })}
          </Alert>
        ) : null}
      </div>
      {page ? (
        <TableScroll label={t('audit')}>
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('date')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('action')}
                </th>
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {t('actor')}
                </th>
                <th scope="col" className="py-2 text-start font-medium">
                  {t('target')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-xs" dir="ltr">
              {page.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 pe-3 font-sans">{date(item.createdAt)}</td>
                  <td className="py-2 pe-3">{item.action}</td>
                  <td className="py-2 pe-3">
                    {item.actorId ? item.actorId.slice(0, 8) : t('system')}
                  </td>
                  <td className="py-2">
                    {item.targetType
                      ? `${item.targetType}:${(item.targetId ?? '').slice(0, 8)}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      ) : null}
    </Panel>
  );
}
