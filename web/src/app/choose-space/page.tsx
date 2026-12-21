'use client';

import { useCallback, useState } from 'react';
import type { DirectorySpace } from '../../lib/api';
import { otherSpaces, yourSpaces } from '../../lib/choose-space';
import { canCreateSpace } from '../../lib/space-permissions';
import { SpacePeoplePanel } from '../../components/SpacePeoplePanel';
import { SpaceCard } from './SpaceCard';
import { CHOOSE_SPACE_CSS } from './styles';
import { useChooseSpace } from './use-choose-space';

function CreateCard({ busy, onCreate }: { busy: boolean; onCreate: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <button type="button" className="cs-card cs-create" onClick={() => setOpen(true)}>
        <h3>Create a new Space</h3>
        <p className="cs-desc">Start a Space for your own team. You will be its admin.</p>
      </button>
    );
  }
  return (
    <form
      className="cs-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onCreate(name.trim());
      }}
    >
      <h3>Name your Space</h3>
      <input
        className="cs-input"
        placeholder="Space name"
        aria-label="Space name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
      <div className="cs-actions">
        <button type="submit" className="cs-primary" disabled={busy || !name.trim()}>
          Create and continue
        </button>
      </div>
    </form>
  );
}

type Handlers = {
  busy: boolean;
  onPrimary: (space: DirectorySpace) => void;
  onWithdraw: (space: DirectorySpace) => void;
  onCreate: (name: string) => void;
  onPeople: (space: DirectorySpace) => void;
};

function Sections({ spaces, orgRole, ...h }: { spaces: DirectorySpace[]; orgRole: string | null } & Handlers) {
  const mine = yourSpaces(spaces);
  const [first, ...restOfMine] = mine;
  const others = [...restOfMine, ...otherSpaces(spaces)];
  const mayCreate = canCreateSpace(orgRole, mine);
  const card = (space: DirectorySpace, hero?: boolean) => (
    <SpaceCard
      key={space.id}
      space={space}
      hero={hero}
      busy={h.busy}
      onPrimary={h.onPrimary}
      onWithdraw={h.onWithdraw}
      onPeople={h.onPeople}
    />
  );
  return (
    <>
      {first && (
        <section className="cs-section" aria-label="Your Space">
          <p className="cs-eyebrow">Your Space</p>
          {card(first, true)}
        </section>
      )}
      {!first && others.length === 0 && !mayCreate && (
        <p className="cs-muted">There are no Spaces to join yet. Ask an admin to add you to one, then sign in again.</p>
      )}
      {(others.length > 0 || mayCreate) && (
        <section className="cs-section" aria-label="Other Spaces">
          <p className="cs-eyebrow">{first ? 'Or choose another' : 'Spaces in your company'}</p>
          <div className="cs-grid">
            {mayCreate && <CreateCard busy={h.busy} onCreate={h.onCreate} />}
            {others.map((s) => card(s))}
          </div>
        </section>
      )}
    </>
  );
}

function ErrorLine({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className="cs-error" role="alert">
      {message}
    </p>
  );
}

export default function ChooseSpacePage() {
  const { data, error, busy, onPrimary, onWithdraw, onCreate, onSignOut } = useChooseSpace();
  const [people, setPeople] = useState<DirectorySpace | null>(null);
  const closePeople = useCallback(() => setPeople(null), []);

  return (
    <main className="cs-page">
      <style>{CHOOSE_SPACE_CSS}</style>
      {!data ? (
        <div className="cs-wrap">{error ? <ErrorLine message={error} /> : <p className="cs-muted">Loading…</p>}</div>
      ) : (
        <div className="cs-wrap">
          <div className="cs-top">
            <p className="cs-brand">ChannelOps</p>
            <button type="button" className="cs-quiet" disabled={busy} onClick={onSignOut}>
              Sign out
            </button>
          </div>
          <h1 className="cs-title">Choose your Space</h1>
          <p className="cs-lede">
            A Space keeps one team&apos;s channels, messages and members apart from another&apos;s. Pick where you want
            to start. You can move between your Spaces at any time.
          </p>
          <ErrorLine message={error} />
          <Sections
            spaces={data.spaces}
            orgRole={data.orgRole}
            busy={busy}
            onPrimary={onPrimary}
            onWithdraw={onWithdraw}
            onCreate={onCreate}
            onPeople={setPeople}
          />
        </div>
      )}
      {people && <SpacePeoplePanel spaceId={people.id} spaceName={people.name} onClose={closePeople} />}
    </main>
  );
}
