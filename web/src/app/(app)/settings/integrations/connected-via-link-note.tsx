export function ConnectedViaLinkNote({ viaLink }: { viaLink: boolean | undefined }) {
  if (!viaLink) return null;
  return <span className="block text-xs text-slate-500">Connected through an install link</span>;
}
