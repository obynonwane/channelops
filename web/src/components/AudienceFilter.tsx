'use client';

type Option = { id: string; name: string };

export function audienceOptions(rows: { audiences?: Option[] | undefined }[]): Option[] {
  const byId = new Map<string, Option>();
  for (const row of rows) for (const a of row.audiences ?? []) byId.set(a.id, a);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export default function AudienceFilter({
  options,
  value,
  onChange,
}: {
  options: Option[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <label className="inline-flex items-center gap-2 text-sm text-slate-600 mb-3">
      Audience
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg px-2 py-1.5 bg-white border border-slate-300 text-slate-900"
      >
        <option value="">All audiences</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
