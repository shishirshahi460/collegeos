'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PERMISSIONS } from '@collegeos/permissions';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Field } from '@/components/common/Field';
import { PageHeader } from '@/components/common/PageHeader';
import { SelectField } from '@/components/common/SelectField';
import { api, errorMessage } from '@/lib/api';
import { useTenant } from '@/lib/tenant-context';

interface Profile {
  name: string;
  subdomain: string;
  email: string;
  phone?: string;
  universityAffiliation?: string;
  address: { province?: string; district?: string; municipality?: string; ward?: string; street?: string };
  timezone: string;
  currency: string;
  dateDisplay: string;
}

interface FormState {
  name: string;
  email: string;
  phone: string;
  universityAffiliation: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  street: string;
  timezone: string;
  currency: string;
  dateDisplay: string;
}

const toForm = (p: Profile): FormState => ({
  name: p.name,
  email: p.email,
  phone: p.phone ?? '',
  universityAffiliation: p.universityAffiliation ?? '',
  province: p.address.province ?? '',
  district: p.address.district ?? '',
  municipality: p.address.municipality ?? '',
  ward: p.address.ward ?? '',
  street: p.address.street ?? '',
  timezone: p.timezone,
  currency: p.currency,
  dateDisplay: p.dateDisplay,
});

// Khali field pathaudaina (server le khali string reject garchha); khali garna ahile milena.
const keep = (value: string) => (value.trim() === '' ? undefined : value.trim());

export default function SettingsPage() {
  const { can } = useTenant();
  const editable = can(PERMISSIONS.COLLEGE_UPDATE);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const zones = useMemo(() => {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    return intl.supportedValuesOf?.('timeZone') ?? ['Asia/Kathmandu', 'Asia/Kolkata', 'UTC'];
  }, []);

  useEffect(() => {
    api<Profile>('/college/profile')
      .then((res) => {
        setProfile(res.data);
        setForm(toForm(res.data));
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const address = {
        province: keep(form.province),
        district: keep(form.district),
        municipality: keep(form.municipality),
        ward: keep(form.ward),
        street: keep(form.street),
      };
      const body = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: keep(form.phone),
        universityAffiliation: keep(form.universityAffiliation),
        address,
        timezone: form.timezone.trim(),
        currency: form.currency.trim().toUpperCase(),
        dateDisplay: form.dateDisplay,
      };
      const res = await api<Profile>('/college/profile', { method: 'PATCH', body: JSON.stringify(body) });
      setProfile(res.data);
      setForm(toForm(res.data));
      setNotice('Settings saved.');
      if (profile && res.data.dateDisplay !== profile.dateDisplay) {
        setNotice('Settings saved. Reloading to apply the new date format...');
        setTimeout(() => window.location.reload(), 900);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!form || !profile) return <p className="text-sm text-slate-500">Loading...</p>;

  const set = (patch: Partial<FormState>) => setForm({ ...form, ...patch });
  const readOnly = !editable;

  return (
    <>
      <PageHeader title="Settings" description="Your college profile and regional settings." />

      {notice ? <div className="mb-4"><Alert variant="success">{notice}</Alert></div> : null}
      {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}
      {readOnly ? (
        <div className="mb-4">
          <Alert variant="info">You can view these settings, but only people with the right permission can change them.</Alert>
        </div>
      ) : null}

      <form onSubmit={save} className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">College</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" required disabled={readOnly} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            <Field label="Web address" name="subdomain" disabled value={`${profile.subdomain}.collegeos.com`} readOnly />
            <Field label="Email" name="email" type="email" required disabled={readOnly} value={form.email} onChange={(e) => set({ email: e.target.value })} />
            <Field label="Phone" name="phone" disabled={readOnly} placeholder="+977 9800000000" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
            <Field label="University affiliation" name="universityAffiliation" disabled={readOnly} value={form.universityAffiliation} onChange={(e) => set({ universityAffiliation: e.target.value })} />
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Address</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Province" name="province" disabled={readOnly} value={form.province} onChange={(e) => set({ province: e.target.value })} />
            <Field label="District" name="district" disabled={readOnly} value={form.district} onChange={(e) => set({ district: e.target.value })} />
            <Field label="Municipality" name="municipality" disabled={readOnly} value={form.municipality} onChange={(e) => set({ municipality: e.target.value })} />
            <Field label="Ward" name="ward" disabled={readOnly} value={form.ward} onChange={(e) => set({ ward: e.target.value })} />
            <Field label="Street" name="street" disabled={readOnly} value={form.street} onChange={(e) => set({ street: e.target.value })} />
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Regional settings</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <Field
                label="Timezone"
                name="timezone"
                list="timezone-options"
                required
                disabled={readOnly}
                value={form.timezone}
                onChange={(e) => set({ timezone: e.target.value })}
              />
              <datalist id="timezone-options">
                {zones.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </div>
            <Field
              label="Currency"
              name="currency"
              required
              maxLength={3}
              disabled={readOnly}
              value={form.currency}
              onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
            />
            <SelectField
              label="Date display"
              name="dateDisplay"
              disabled={readOnly}
              value={form.dateDisplay}
              onChange={(e) => set({ dateDisplay: e.target.value })}
              options={[
                { value: 'AD', label: 'AD (English dates)' },
                { value: 'BS', label: 'BS (Bikram Sambat)' },
                { value: 'BOTH', label: 'Both' },
              ]}
            />
          </div>
          <p className="mt-3 text-xs text-slate-500">Nepal usually uses Asia/Kathmandu and NPR.</p>
        </section>

        {editable ? (
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Save settings
            </Button>
          </div>
        ) : null}
      </form>
    </>
  );
}