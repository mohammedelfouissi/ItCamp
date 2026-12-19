'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Alert, Button, Field, useErrorMessage } from '@/components/ui/form';
import { useRouter } from '@/i18n/navigation';
import { apiRequest, formText } from '@/lib/client-api';

export function NewCourseForm() {
  const t = useTranslations('Studio');
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ id: string }>('POST', '/authoring/courses', {
      title: formText(new FormData(e.currentTarget), 'title'),
    });
    setBusy(false);
    if (res.ok) router.push(`/studio/courses/${res.data.id}`);
    else setError(errorMessage(res.error));
  };

  return (
    <form
      method="post"
      onSubmit={(e) => void onSubmit(e)}
      className="flex flex-wrap items-end gap-3"
    >
      <Field
        label={t('newCourseTitle')}
        name="title"
        required
        minLength={3}
        maxLength={160}
        className="min-w-64 flex-1"
      />
      <Button type="submit" busy={busy}>
        {t('createCourse')}
      </Button>
      {error ? (
        <div className="w-full">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
    </form>
  );
}
