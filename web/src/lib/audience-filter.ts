type HasAudiences = { audiences?: { id: string }[] | undefined };

export function filterByAudience<T extends HasAudiences>(rows: T[], audienceId: string): T[] {
  if (audienceId === '') return rows;
  return rows.filter((r) => (r.audiences ?? []).some((a) => a.id === audienceId));
}
