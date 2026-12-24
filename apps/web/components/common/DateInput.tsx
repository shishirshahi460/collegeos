'use client';

import {
  adToBs,
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  BS_MONTH_NAMES,
  bsToAd,
  daysInBsMonth,
  formatDate,
  isInSupportedAdRange,
  isIsoDate,
  isValidBsDate,
  todayInTimezone,
} from '@collegeos/calendar';
import { useMemo, useRef, useState, useEffect } from 'react';
import { useTenant } from '@/lib/tenant-context';
import { Field } from './Field';

interface DateInputProps {
  label: string;
  name: string;
  /** Always an AD "YYYY-MM-DD" string, or '' when empty. */
  value: string;
  /** Always receives an AD "YYYY-MM-DD" string, or '' while the date is incomplete. */
  onChange: (iso: string) => void;
  required?: boolean;
  disabled?: boolean;
}

interface Parts {
  year: string;
  month: string;
  day: string;
}

const EMPTY: Parts = { year: '', month: '', day: '' };

function toParts(iso: string): Parts {
  if (!isIsoDate(iso) || !isInSupportedAdRange(iso)) return EMPTY;
  const bs = adToBs(iso);
  return { year: String(bs.year), month: String(bs.month), day: String(bs.day) };
}

const selectClass =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:bg-slate-50';

function BsDateInput({ label, name, value, onChange, required, disabled }: DateInputProps) {
  const [parts, setParts] = useState<Parts>(() => toParts(value));
  const lastEmitted = useRef(value);

  // Bahira bata value badliyo (jastai edit form kholda) bhane parts sync garne.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setParts(toParts(value));
    }
  }, [value]);

  const years = useMemo(() => {
    let centre = 2083;
    try {
      centre = adToBs(todayInTimezone('Asia/Kathmandu')).year;
    } catch {
      // aajako date BS range bahira bhaye default
    }
    const first = Math.max(BS_MIN_YEAR, centre - 40);
    const last = Math.min(BS_MAX_YEAR, centre + 8);
    const list: number[] = [];
    for (let y = last; y >= first; y -= 1) list.push(y);
    const chosen = Number(parts.year);
    if (chosen && !list.includes(chosen)) list.push(chosen);
    return list.sort((a, b) => b - a);
  }, [parts.year]);

  function update(next: Parts) {
    setParts(next);
    let iso = '';
    if (next.year && next.month && next.day) {
      const y = Number(next.year);
      const m = Number(next.month);
      const d = Number(next.day);
      if (isValidBsDate(y, m, d)) iso = bsToAd(y, m, d);
    }
    if (iso !== lastEmitted.current) {
      lastEmitted.current = iso;
      onChange(iso);
    }
  }

  function setPart(patch: Partial<Parts>) {
    const next = { ...parts, ...patch };
    // Mahina badalda din tyo mahina ma chhaina bhane hataune (jastai 31 -> 30 din ko mahina).
    if (next.year && next.month && next.day && !isValidBsDate(Number(next.year), Number(next.month), Number(next.day))) {
      next.day = '';
    }
    update(next);
  }

  const dayCount = parts.year && parts.month ? daysInBsMonth(Number(parts.year), Number(parts.month)) : 32;
  const outside = isIsoDate(value) && !isInSupportedAdRange(value);

  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 block text-sm font-medium text-slate-700">{label} (BS)</legend>
      <div className="grid grid-cols-[1fr_1.3fr_0.8fr] gap-2">
        <select
          aria-label={`${label} year`}
          name={`${name}-year`}
          required={required}
          className={selectClass}
          value={parts.year}
          onChange={(e) => setPart({ year: e.target.value })}
        >
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} month`}
          name={`${name}-month`}
          required={required}
          className={selectClass}
          value={parts.month}
          onChange={(e) => setPart({ month: e.target.value })}
        >
          <option value="">Month</option>
          {BS_MONTH_NAMES.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} day`}
          name={`${name}-day`}
          required={required}
          className={selectClass}
          value={parts.day}
          onChange={(e) => setPart({ day: e.target.value })}
        >
          <option value="">Day</option>
          {Array.from({ length: dayCount }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {isIsoDate(value) ? (
        <p className="mt-1 text-xs text-slate-500">
          {outside ? `Outside the BS calendar range: ${formatDate(value, 'AD')}` : `AD: ${formatDate(value, 'AD')}`}
        </p>
      ) : null}
    </fieldset>
  );
}

export function DateInput(props: DateInputProps) {
  const { me } = useTenant();
  const mode = me.college.dateDisplay;

  if (mode === 'BS') return <BsDateInput {...props} />;

  return (
    <div>
      <Field
        label={props.label}
        name={props.name}
        type="date"
        required={props.required}
        disabled={props.disabled}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {mode === 'BOTH' && isIsoDate(props.value) && isInSupportedAdRange(props.value) ? (
        <p className="mt-1 text-xs text-slate-500">BS: {formatDate(props.value, 'BS')}</p>
      ) : null}
    </div>
  );
}