'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { emailImages, type LibraryImage } from '../lib/email-designs-api';

/** The Space whose pictures a picture field can offer. Without one, a field only uploads. */
export const LibrarySpace = createContext<string | null>(null);
export const useLibrarySpace = () => useContext(LibrarySpace);

const muted = { color: 'var(--color-text-secondary)' } as const;

function useImages(spaceId: string, reloadKey: number) {
  const [images, setImages] = useState<LibraryImage[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    setImages(null);
    setNext(null);
    setFailed(false);
    emailImages
      .list(spaceId)
      .then((r) => {
        if (stale) return;
        setImages(r.images);
        setNext(r.nextCursor ?? null);
      })
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [spaceId, reloadKey]);
  const more = async () => {
    if (!next) return;
    try {
      const r = await emailImages.list(spaceId, next);
      setImages((all) => [...(all ?? []), ...r.images]);
      setNext(r.nextCursor ?? null);
    } catch {
      setFailed(true);
    }
  };
  return { images, failed, hasMore: next !== null, more };
}

function Tile({
  image,
  onPick,
  onRemove,
}: {
  image: LibraryImage;
  onPick?: (() => void) | undefined;
  onRemove?: (() => void) | undefined;
}) {
  const picture = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image.url} alt={image.name} className="h-20 w-full object-contain rounded-lg" />
  );
  return (
    <li className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--color-border)' }}>
      {onPick ? (
        <button type="button" className="block w-full" aria-label={`Use ${image.name}`} onClick={onPick}>
          {picture}
        </button>
      ) : (
        picture
      )}
      <p className="text-xs truncate" style={muted}>
        {image.name}
      </p>
      {onRemove && (
        <button type="button" className="text-xs underline" style={muted} onClick={onRemove}>
          {`Remove ${image.name}`}
        </button>
      )}
    </li>
  );
}

/** The Space's uploaded pictures. Give `onPick` to choose one; give `manage` to let people remove them. */
export default function PictureGrid({
  spaceId,
  onPick,
  manage = false,
  reloadKey = 0,
}: {
  spaceId: string;
  onPick?: (url: string) => void;
  manage?: boolean;
  reloadKey?: number;
}) {
  const [bump, setBump] = useState(0);
  const [problem, setProblem] = useState('');
  const { images, failed, hasMore, more } = useImages(spaceId, reloadKey + bump);
  if (failed)
    return (
      <p className="text-sm" style={muted}>
        We could not load the pictures.
      </p>
    );
  if (!images)
    return (
      <p className="text-sm" style={muted}>
        Loading…
      </p>
    );
  if (images.length === 0)
    return (
      <p className="text-sm" style={muted}>
        No pictures yet. Upload one in a design.
      </p>
    );

  async function remove(image: LibraryImage) {
    setProblem('');
    try {
      await emailImages.remove(image.id);
      setBump((n) => n + 1);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'That did not work. Try again.');
    }
  }

  return (
    <div className="space-y-2">
      {problem && (
        <p className="text-sm text-red-600" role="alert">
          {problem}
        </p>
      )}
      <ul className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
        {images.map((image) => (
          <Tile
            key={image.id}
            image={image}
            onPick={onPick && (() => onPick(image.url))}
            onRemove={manage && image.canRemove !== false ? () => void remove(image) : undefined}
          />
        ))}
      </ul>
      {hasMore && (
        <button type="button" className="text-sm underline" style={muted} onClick={() => void more()}>
          Show more pictures
        </button>
      )}
    </div>
  );
}

export function PictureLibrarySection({ spaceId }: { spaceId: string }) {
  const [opened, setOpened] = useState(0);
  return (
    <details
      className="rounded-lg border px-3 py-2"
      style={{ borderColor: 'var(--color-border)' }}
      onToggle={(e) => e.currentTarget.open && setOpened((n) => n + 1)}
    >
      <summary className="text-sm font-semibold cursor-pointer">Your pictures</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs" style={muted}>
          Pictures uploaded in this Space. A picture used by a saved design or an email that is not sent yet cannot be
          removed.
        </p>
        <PictureGrid spaceId={spaceId} manage reloadKey={opened} />
      </div>
    </details>
  );
}

/** The "choose from your pictures" button and the grid it opens, for a picture field inside a Space. */
export function LibraryChoice({ buttonClass, onPick }: { buttonClass: string; onPick: (url: string) => void }) {
  const spaceId = useLibrarySpace();
  const [open, setOpen] = useState(false);
  if (!spaceId) return null;
  return (
    <div className="space-y-2">
      <button type="button" className={buttonClass} style={muted} onClick={() => setOpen((v) => !v)}>
        {open ? 'Close your pictures' : 'Choose from your pictures'}
      </button>
      {open && (
        <PictureGrid
          spaceId={spaceId}
          onPick={(url) => {
            setOpen(false);
            onPick(url);
          }}
        />
      )}
    </div>
  );
}
