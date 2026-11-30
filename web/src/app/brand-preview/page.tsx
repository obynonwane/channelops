// Brand direction preview — select one before full implementation proceeds.
// Visit /brand-preview in dev to compare.

export const metadata = { title: 'Brand directions — ChannelOps' };

/* ─────────────────────────────────────────────────────────────────────────── */
/*  DIRECTION A — "RIPPLE"                                                     */
/*  Dark-first. Electric violet. Precision instrument.                         */
/*  Broadcast arcs radiate from a source dot; a return arc closes the loop.   */
/* ─────────────────────────────────────────────────────────────────────────── */

const A = {
  bg: '#0B0C10',
  surface: '#141520',
  surfaceEl: '#1C1D2E',
  border: 'rgba(124,58,237,0.18)',
  accent: '#7C3AED',
  accentHov: '#6D28D9',
  text: '#E8E9F0',
  textSub: '#9598B0',
  radius: 3,
};

function ARippleMark({ s = 32, color = A.accent }: { s?: number; color?: string }) {
  return (
    <svg width={s} height={s} viewBox="0 0 32 32" fill="none">
      {/* Source dot */}
      <circle cx="5" cy="16" r="2.5" fill={color} />
      {/* Arc 1 — close, fully opaque */}
      <path d="M 10 10 A 6 6 0 0 1 10 22" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {/* Arc 2 — medium */}
      <path d="M 15 7 A 9 9 0 0 1 15 25" stroke={color} strokeWidth="1.75" strokeLinecap="round" opacity="0.65" />
      {/* Arc 3 — far */}
      <path d="M 20 4 A 12 12 0 0 1 20 28" stroke={color} strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
      {/* Return arc — response looping back from far right */}
      <path d="M 27 12 C 31 12 31 20 27 20" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function AWordmark({ color = A.text }: { color?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <ARippleMark s={26} color={A.accent} />
      <span
        style={{
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 17,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color,
        }}
      >
        Channel<span style={{ color: A.accent }}>Ops</span>
      </span>
    </div>
  );
}

function ACard() {
  return (
    <section
      style={{
        background: A.bg,
        borderRadius: 14,
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.08)',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Header */}
      <div style={{ padding: '20px 24px 16px', borderBottom: `1px solid ${A.border}` }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: A.textSub,
            marginBottom: 14,
          }}
        >
          Direction A — Ripple
        </div>
        <AWordmark />
      </div>

      {/* Specimens */}
      <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* One-colour */}
        <div>
          <Label>One-colour</Label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ padding: '10px 14px', background: A.accent, borderRadius: A.radius }}>
              <AWordmark color="#fff" />
            </div>
            <div style={{ padding: '10px 14px', background: '#fff', borderRadius: A.radius }}>
              <AWordmark color={A.accent} />
            </div>
          </div>
        </div>

        {/* Favicon sizes */}
        <div>
          <Label>Mark at scale</Label>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <ARippleMark s={48} />
            <ARippleMark s={32} />
            <ARippleMark s={20} />
            <ARippleMark s={16} />
            <ARippleMark s={12} />
          </div>
        </div>

        {/* Palette */}
        <div>
          <Label>Palette</Label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { hex: '#0B0C10', name: 'Void' },
              { hex: '#141520', name: 'Surface' },
              { hex: '#7C3AED', name: 'Violet' },
              { hex: '#A78BFA', name: 'Violet Lt' },
              { hex: '#E8E9F0', name: 'Text' },
            ].map((c) => (
              <div key={c.hex} style={{ textAlign: 'center' }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 6,
                    background: c.hex,
                    border: '1px solid rgba(255,255,255,0.1)',
                    marginBottom: 4,
                  }}
                />
                <div style={{ fontSize: 10, color: A.textSub, fontWeight: 500 }}>{c.name}</div>
                <div style={{ fontSize: 9, color: A.textSub, opacity: 0.6 }}>{c.hex}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Type */}
        <div>
          <Label>Type</Label>
          <div
            style={{ background: A.surface, borderRadius: 8, padding: '14px 16px', border: `1px solid ${A.border}` }}
          >
            <p
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: A.text,
                margin: '0 0 4px',
                lineHeight: 1.2,
              }}
            >
              One message out.
            </p>
            <p
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: A.accent,
                margin: '0 0 10px',
                lineHeight: 1.2,
              }}
            >
              Every response back.
            </p>
            <p style={{ fontSize: 13, color: A.textSub, lineHeight: 1.6, margin: 0 }}>
              Inter 800 heading — Inter 400 body. No separate display face. Tight letter-spacing (-0.03em) at headline
              sizes.
            </p>
          </div>
        </div>

        {/* Button */}
        <div>
          <Label>Button</Label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              style={{
                background: A.accent,
                color: '#fff',
                border: 'none',
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: A.radius,
                fontSize: 13,
                fontWeight: 600,
                letterSpacing: '-0.01em',
              }}
            >
              Get started
            </button>
            <button
              style={{
                background: 'transparent',
                color: A.text,
                border: `1px solid ${A.border}`,
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: A.radius,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              See a demo
            </button>
          </div>
        </div>

        {/* Surfaces */}
        <div>
          <Label>Surfaces</Label>
          <div style={{ display: 'flex', gap: 10 }}>
            <div
              style={{
                flex: 1,
                background: A.bg,
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: A.textSub, marginBottom: 6 }}>Base</div>
              <div style={{ height: 2, background: A.accent, borderRadius: 2, width: '40%' }} />
            </div>
            <div
              style={{ flex: 1, background: A.surface, border: `1px solid ${A.border}`, borderRadius: 8, padding: 12 }}
            >
              <div style={{ fontSize: 10, color: A.textSub, marginBottom: 6 }}>Panel</div>
              <div style={{ height: 2, background: A.accent, borderRadius: 2, width: '60%' }} />
            </div>
            <div
              style={{
                flex: 1,
                background: A.surfaceEl,
                border: `1px solid ${A.border}`,
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: A.textSub, marginBottom: 6 }}>Elevated</div>
              <div style={{ height: 2, background: A.accent, borderRadius: 2, width: '75%' }} />
            </div>
          </div>
        </div>

        {/* Mini hero */}
        <div>
          <Label>Mini hero composition</Label>
          <MiniHeroA />
        </div>
      </div>
    </section>
  );
}

function MiniHeroA() {
  return (
    <div
      style={{
        background: A.bg,
        border: `1px solid ${A.border}`,
        borderRadius: 10,
        padding: '20px 24px',
        textAlign: 'center',
      }}
    >
      <div style={{ marginBottom: 8 }}>
        <AWordmark />
      </div>
      <p
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.03em',
          color: A.text,
          margin: '12px 0 2px',
          lineHeight: 1.2,
        }}
      >
        One message out.
      </p>
      <p
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.03em',
          color: A.accent,
          margin: '0 0 10px',
          lineHeight: 1.2,
        }}
      >
        Every response back.
      </p>
      <p style={{ fontSize: 11, color: A.textSub, marginBottom: 16 }}>
        Format once. Deliver to every channel. See every reply.
      </p>
      {/* Micro scene */}
      <div
        style={{
          background: A.surface,
          border: `1px solid ${A.border}`,
          borderRadius: 8,
          padding: '12px 14px',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          textAlign: 'left',
          maxWidth: 340,
          margin: '0 auto',
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: A.textSub, marginBottom: 4 }}>ANNOUNCEMENT</div>
          <div style={{ fontSize: 11, color: A.text, lineHeight: 1.5 }}>API v3 is now live. All partners notified.</div>
        </div>
        <ARippleMark s={28} />
      </div>
      <div style={{ fontSize: 10, color: A.textSub, marginTop: 10 }}>Dark-first · Inter 800 · Electric violet</div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  DIRECTION B — "CHORUS"                                                     */
/*  Light editorial. Ink + vermillion. Confident, warm, human.                */
/*  Bold C-arc mark: broadcasts out, hook returns confirming response.         */
/* ─────────────────────────────────────────────────────────────────────────── */

const B = {
  bg: '#F7F6F3',
  surface: '#FFFFFF',
  surfaceEl: '#EFEDE9',
  border: '#DDD9D3',
  accent: '#C84000',
  accentHov: '#A83800',
  text: '#0F0E0C',
  textSub: '#6B6560',
  radius: 2,
};

function BChorusMark({ s = 32, color = B.accent }: { s?: number; color?: string }) {
  return (
    <svg width={s} height={s} viewBox="0 0 32 32" fill="none">
      {/* Bold C arc: opens to the right */}
      <path d="M 26 8 A 12 12 0 1 0 26 24" stroke={color} strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* Broadcast strokes from the opening */}
      <path d="M 26 8  L 30 6" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
      <path d="M 26 16 L 31 16" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
      <path d="M 26 24 L 30 26" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function BWordmark({ dark = false }: { dark?: boolean }) {
  const col = dark ? '#fff' : B.text;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <BChorusMark s={26} color={dark ? '#fff' : B.accent} />
      <span
        style={{
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 17,
          fontWeight: 700,
          letterSpacing: '-0.01em',
          color: col,
        }}
      >
        ChannelOps
      </span>
    </div>
  );
}

function BCard() {
  return (
    <section
      style={{
        background: B.surface,
        borderRadius: 14,
        overflow: 'hidden',
        border: `1px solid ${B.border}`,
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Header */}
      <div style={{ padding: '20px 24px 16px', background: B.bg, borderBottom: `1px solid ${B.border}` }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: B.textSub,
            marginBottom: 14,
          }}
        >
          Direction B — Chorus
        </div>
        <BWordmark />
      </div>

      <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* One-colour */}
        <div>
          <Label dark>One-colour</Label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ padding: '10px 14px', background: B.text, borderRadius: B.radius }}>
              <BWordmark dark />
            </div>
            <div style={{ padding: '10px 14px', background: B.accent, borderRadius: B.radius }}>
              <BWordmark dark />
            </div>
          </div>
        </div>

        {/* Mark at scale */}
        <div>
          <Label dark>Mark at scale</Label>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <BChorusMark s={48} />
            <BChorusMark s={32} />
            <BChorusMark s={20} />
            <BChorusMark s={16} />
            <BChorusMark s={12} />
          </div>
        </div>

        {/* Palette */}
        <div>
          <Label dark>Palette</Label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { hex: '#F7F6F3', name: 'Parchment' },
              { hex: '#EFEDE9', name: 'Subtle' },
              { hex: '#C84000', name: 'Vermillion' },
              { hex: '#0F0E0C', name: 'Ink' },
              { hex: '#6B6560', name: 'Text Sub' },
            ].map((c) => (
              <div key={c.hex} style={{ textAlign: 'center' }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 6,
                    background: c.hex,
                    border: `1px solid ${B.border}`,
                    marginBottom: 4,
                  }}
                />
                <div style={{ fontSize: 10, color: B.textSub, fontWeight: 500 }}>{c.name}</div>
                <div style={{ fontSize: 9, color: B.textSub, opacity: 0.7 }}>{c.hex}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Type */}
        <div>
          <Label dark>Type</Label>
          <div style={{ background: B.bg, borderRadius: 8, padding: '14px 16px', border: `1px solid ${B.border}` }}>
            <p
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: B.text,
                margin: '0 0 4px',
                lineHeight: 1.2,
              }}
            >
              One message out.
            </p>
            <p
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: B.accent,
                margin: '0 0 10px',
                lineHeight: 1.2,
              }}
            >
              Every response back.
            </p>
            <p style={{ fontSize: 13, color: B.textSub, lineHeight: 1.6, margin: 0 }}>
              Inter 800 heading — Inter 400 body. Warm editorial rhythm. Vermillion accent on the second line only,
              always.
            </p>
          </div>
        </div>

        {/* Button */}
        <div>
          <Label dark>Button</Label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              style={{
                background: B.text,
                color: '#fff',
                border: 'none',
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: B.radius,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Get started
            </button>
            <button
              style={{
                background: 'transparent',
                color: B.text,
                border: `1px solid ${B.border}`,
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: B.radius,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              See a demo
            </button>
          </div>
        </div>

        {/* Surfaces */}
        <div>
          <Label dark>Surfaces</Label>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, background: B.bg, border: `1px solid ${B.border}`, borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 10, color: B.textSub, marginBottom: 6 }}>Base</div>
              <div style={{ height: 2, background: B.accent, borderRadius: 2, width: '40%' }} />
            </div>
            <div
              style={{ flex: 1, background: B.surface, border: `1px solid ${B.border}`, borderRadius: 8, padding: 12 }}
            >
              <div style={{ fontSize: 10, color: B.textSub, marginBottom: 6 }}>Panel</div>
              <div style={{ height: 2, background: B.accent, borderRadius: 2, width: '60%' }} />
            </div>
            <div
              style={{
                flex: 1,
                background: B.surfaceEl,
                border: `1px solid ${B.border}`,
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: B.textSub, marginBottom: 6 }}>Elevated</div>
              <div style={{ height: 2, background: B.accent, borderRadius: 2, width: '75%' }} />
            </div>
          </div>
        </div>

        {/* Mini hero */}
        <div>
          <Label dark>Mini hero composition</Label>
          <MiniHeroB />
        </div>
      </div>
    </section>
  );
}

function MiniHeroB() {
  return (
    <div
      style={{
        background: B.bg,
        border: `1px solid ${B.border}`,
        borderRadius: 10,
        padding: '20px 24px',
        textAlign: 'center',
      }}
    >
      <BWordmark />
      <p
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          color: B.text,
          margin: '12px 0 2px',
          lineHeight: 1.2,
        }}
      >
        One message out.
      </p>
      <p
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.02em',
          color: B.accent,
          margin: '0 0 10px',
          lineHeight: 1.2,
        }}
      >
        Every response back.
      </p>
      <p style={{ fontSize: 11, color: B.textSub, marginBottom: 16 }}>
        Format once. Deliver to every channel. See every reply.
      </p>
      <div
        style={{
          background: B.surface,
          border: `1px solid ${B.border}`,
          borderRadius: 4,
          padding: '12px 14px',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          textAlign: 'left',
          maxWidth: 340,
          margin: '0 auto',
        }}
      >
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: B.accent,
              marginBottom: 4,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
            }}
          >
            Announcement
          </div>
          <div style={{ fontSize: 11, color: B.text, lineHeight: 1.5 }}>API v3 is now live. All partners notified.</div>
        </div>
        <BChorusMark s={28} />
      </div>
      <div style={{ fontSize: 10, color: B.textSub, marginTop: 10 }}>
        Light editorial · Inter 800 · Vermillion + Ink
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  DIRECTION C — "RELAY"                                                      */
/*  Slate dark. Sky blue. Infrastructure trust. B2B approachable.             */
/*  Three nodes connected left-to-right; curved return path under = relay.    */
/* ─────────────────────────────────────────────────────────────────────────── */

const C = {
  bg: '#0F172A',
  surface: '#1E293B',
  surfaceEl: '#293548',
  border: 'rgba(14,165,233,0.15)',
  accent: '#0EA5E9',
  accentHov: '#0284C7',
  text: '#F1F5F9',
  textSub: '#94A3B8',
  radius: 6,
};

function CRelayMark({ s = 32, color = C.accent }: { s?: number; color?: string }) {
  return (
    <svg width={s} height={s} viewBox="0 0 32 32" fill="none">
      {/* Three delivery nodes */}
      <circle cx="4" cy="10" r="2.5" fill={color} />
      <circle cx="16" cy="10" r="2.5" fill={color} opacity="0.75" />
      <circle cx="28" cy="10" r="2.5" fill={color} opacity="0.5" />
      {/* Forward paths (delivery) */}
      <path d="M 6.5 10 L 13.5 10" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M 18.5 10 L 25.5 10" stroke={color} strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
      {/* Return arc: sweeps back under all three nodes */}
      <path d="M 28 12.5 C 28 22 4 22 4 12.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" fill="none" />
      {/* Return dot at origin */}
      <circle cx="4" cy="22" r="1.5" fill={color} opacity="0.8" />
    </svg>
  );
}

function CWordmark({ color = C.text }: { color?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <CRelayMark s={26} color={C.accent} />
      <span
        style={{
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 17,
          fontWeight: 600,
          letterSpacing: '0.01em',
          color,
        }}
      >
        ChannelOps
      </span>
    </div>
  );
}

function CCard() {
  return (
    <section
      style={{
        background: C.bg,
        borderRadius: 14,
        overflow: 'hidden',
        border: `1px solid ${C.border}`,
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Header */}
      <div style={{ padding: '20px 24px 16px', borderBottom: `1px solid ${C.border}` }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: C.textSub,
            marginBottom: 14,
          }}
        >
          Direction C — Relay
        </div>
        <CWordmark />
      </div>

      <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* One-colour */}
        <div>
          <Label>One-colour</Label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ padding: '10px 14px', background: C.accent, borderRadius: C.radius }}>
              <CWordmark color="#fff" />
            </div>
            <div style={{ padding: '10px 14px', background: '#fff', borderRadius: C.radius }}>
              <CWordmark color={C.bg} />
            </div>
          </div>
        </div>

        {/* Mark at scale */}
        <div>
          <Label>Mark at scale</Label>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
            <CRelayMark s={48} />
            <CRelayMark s={32} />
            <CRelayMark s={20} />
            <CRelayMark s={16} />
            <CRelayMark s={12} />
          </div>
        </div>

        {/* Palette */}
        <div>
          <Label>Palette</Label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { hex: '#0F172A', name: 'Slate 900' },
              { hex: '#1E293B', name: 'Slate 800' },
              { hex: '#0EA5E9', name: 'Sky 500' },
              { hex: '#38BDF8', name: 'Sky 400' },
              { hex: '#F1F5F9', name: 'Text' },
            ].map((c) => (
              <div key={c.hex} style={{ textAlign: 'center' }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 6,
                    background: c.hex,
                    border: '1px solid rgba(255,255,255,0.08)',
                    marginBottom: 4,
                  }}
                />
                <div style={{ fontSize: 10, color: C.textSub, fontWeight: 500 }}>{c.name}</div>
                <div style={{ fontSize: 9, color: C.textSub, opacity: 0.6 }}>{c.hex}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Type */}
        <div>
          <Label>Type</Label>
          <div
            style={{ background: C.surface, borderRadius: 8, padding: '14px 16px', border: `1px solid ${C.border}` }}
          >
            <p
              style={{
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: C.text,
                margin: '0 0 4px',
                lineHeight: 1.2,
              }}
            >
              One message out.
            </p>
            <p
              style={{
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: C.accent,
                margin: '0 0 10px',
                lineHeight: 1.2,
              }}
            >
              Every response back.
            </p>
            <p style={{ fontSize: 13, color: C.textSub, lineHeight: 1.6, margin: 0 }}>
              Inter 700 heading — Inter 400 body. Infrastructure confidence. Slightly wider tracking at caption/label
              sizes (0.04em).
            </p>
          </div>
        </div>

        {/* Button */}
        <div>
          <Label>Button</Label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              style={{
                background: C.accent,
                color: '#fff',
                border: 'none',
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: C.radius,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Get started
            </button>
            <button
              style={{
                background: 'transparent',
                color: C.text,
                border: `1px solid ${C.border}`,
                cursor: 'pointer',
                padding: '9px 18px',
                borderRadius: C.radius,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              See a demo
            </button>
          </div>
        </div>

        {/* Surfaces */}
        <div>
          <Label>Surfaces</Label>
          <div style={{ display: 'flex', gap: 10 }}>
            <div
              style={{
                flex: 1,
                background: C.bg,
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: C.textSub, marginBottom: 6 }}>Base</div>
              <div style={{ height: 2, background: C.accent, borderRadius: 2, width: '40%' }} />
            </div>
            <div
              style={{ flex: 1, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: 12 }}
            >
              <div style={{ fontSize: 10, color: C.textSub, marginBottom: 6 }}>Panel</div>
              <div style={{ height: 2, background: C.accent, borderRadius: 2, width: '60%' }} />
            </div>
            <div
              style={{
                flex: 1,
                background: C.surfaceEl,
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                padding: 12,
              }}
            >
              <div style={{ fontSize: 10, color: C.textSub, marginBottom: 6 }}>Elevated</div>
              <div style={{ height: 2, background: C.accent, borderRadius: 2, width: '75%' }} />
            </div>
          </div>
        </div>

        {/* Mini hero */}
        <div>
          <Label>Mini hero composition</Label>
          <MiniHeroC />
        </div>
      </div>
    </section>
  );
}

function MiniHeroC() {
  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        padding: '20px 24px',
        textAlign: 'center',
      }}
    >
      <CWordmark />
      <p
        style={{
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: C.text,
          margin: '12px 0 2px',
          lineHeight: 1.2,
        }}
      >
        One message out.
      </p>
      <p
        style={{
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: C.accent,
          margin: '0 0 10px',
          lineHeight: 1.2,
        }}
      >
        Every response back.
      </p>
      <p style={{ fontSize: 11, color: C.textSub, marginBottom: 16 }}>
        Format once. Deliver to every channel. See every reply.
      </p>
      <div
        style={{
          background: C.surface,
          border: `1px solid ${C.border}`,
          borderRadius: C.radius,
          padding: '12px 14px',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          textAlign: 'left',
          maxWidth: 340,
          margin: '0 auto',
        }}
      >
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: C.textSub,
              marginBottom: 4,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
            }}
          >
            Announcement
          </div>
          <div style={{ fontSize: 11, color: C.text, lineHeight: 1.5 }}>API v3 is now live. All partners notified.</div>
        </div>
        <CRelayMark s={28} />
      </div>
      <div style={{ fontSize: 10, color: C.textSub, marginTop: 10 }}>Slate dark · Inter 700 · Sky blue</div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Shared helper                                                              */
/* ─────────────────────────────────────────────────────────────────────────── */

function Label({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p
      style={{
        fontSize: 10,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
        color: dark ? '#9CA3AF' : 'rgba(255,255,255,0.4)',
        marginBottom: 8,
        margin: '0 0 8px',
      }}
    >
      {children}
    </p>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Page                                                                       */
/* ─────────────────────────────────────────────────────────────────────────── */

export default function BrandPreviewPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#0A0A0B',
        padding: '48px 32px 80px',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Header */}
      <div style={{ maxWidth: 1200, margin: '0 auto 40px' }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.3)',
            marginBottom: 10,
          }}
        >
          Internal · Brand directions
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', color: '#fff', margin: '0 0 8px' }}>
          Three brand directions
        </h1>
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.45)', margin: 0, maxWidth: 560, lineHeight: 1.6 }}>
          Each direction is meaningfully distinct in mark concept, colour philosophy, typographic character, and surface
          treatment. Select one — implementation follows your choice without further approval requests.
        </p>
      </div>

      {/* Direction comparison table */}
      <div style={{ maxWidth: 1200, margin: '0 auto 48px', overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              <th
                style={{
                  padding: '10px 16px',
                  textAlign: 'left',
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.3)',
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  fontSize: 10,
                }}
              >
                Attribute
              </th>
              <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'rgba(255,255,255,0.5)' }}>
                A — Ripple
              </th>
              <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'rgba(255,255,255,0.5)' }}>
                B — Chorus
              </th>
              <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'rgba(255,255,255,0.5)' }}>
                C — Relay
              </th>
            </tr>
          </thead>
          <tbody>
            {[
              [
                'Mark concept',
                'Concentric arcs radiate from dot; return arc closes',
                'Bold C-arc broadcasts right; strokes fan out from opening',
                'Three nodes connected L→R; curve returns under all',
              ],
              ['Palette', 'Near-black + electric violet', 'Warm parchment + ink + vermillion', 'Slate 900 + sky blue'],
              ['Mode', 'Dark-first', 'Light-first', 'Dark-first'],
              [
                'Type weight',
                'Inter 800, −0.03em',
                'Inter 800, −0.02em, editorial',
                'Inter 700, −0.02em, +tracking labels',
              ],
              ['Button radius', '3px (precision)', '2px (editorial sharp)', '6px (approachable)'],
              [
                'Tone',
                'Precision instrument, technical power',
                'Human, confident, editorial warm',
                'Infrastructure trust, B2B approachable',
              ],
              [
                'Fits if…',
                'Positioning toward eng/ops, dev tools',
                'Positioning toward comms/marketing teams',
                'Positioning toward ops/infrastructure',
              ],
            ].map(([attr, a, b, c]) => (
              <tr key={attr as string} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <td
                  style={{
                    padding: '10px 16px',
                    color: 'rgba(255,255,255,0.35)',
                    fontWeight: 600,
                    fontSize: 10,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {attr}
                </td>
                <td style={{ padding: '10px 16px' }}>{a}</td>
                <td style={{ padding: '10px 16px' }}>{b}</td>
                <td style={{ padding: '10px 16px' }}>{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Three direction cards */}
      <div
        style={{
          maxWidth: 1200,
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 24,
          alignItems: 'start',
        }}
      >
        <ACard />
        <BCard />
        <CCard />
      </div>

      {/* Footer instruction */}
      <div
        style={{
          maxWidth: 1200,
          margin: '48px auto 0',
          padding: '20px 24px',
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 10,
          fontSize: 13,
          color: 'rgba(255,255,255,0.4)',
          lineHeight: 1.6,
        }}
      >
        <strong style={{ color: 'rgba(255,255,255,0.7)' }}>Next step:</strong> Reply with A, B, or C. Full
        implementation — hero, nav, sections, mobile layout, 8-step animation, public demo — follows immediately from
        your selection. No further approval steps.
      </div>
    </div>
  );
}
