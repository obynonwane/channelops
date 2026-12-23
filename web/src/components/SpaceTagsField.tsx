'use client';

import { useEffect, useState } from 'react';
import { partners as partnersApi } from '../lib/api';
import { TagsField } from './TagsField';

/** A tags field that offers the tags this Space's partners already use. */
export function SpaceTagsField({
  spaceId,
  value,
  onChange,
}: {
  spaceId: string | null;
  value: string[];
  onChange: (tags: string[]) => void;
}) {
  const [suggestions, setSuggestions] = useState<{ tag: string; count: number }[]>([]);
  useEffect(() => {
    if (!spaceId) return;
    partnersApi
      .tags(spaceId)
      .then((r) => setSuggestions(r.tags))
      .catch(() => setSuggestions([]));
  }, [spaceId]);
  return <TagsField value={value} onChange={onChange} suggestions={suggestions} />;
}
