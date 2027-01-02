import { EmptyState, PageHead } from '@/components/ui';

export default function NotFound() {
  return (
    <div className="ui-page">
      <PageHead title="Page not found">
        That page does not exist. Use the menu on the left to find what you need.
      </PageHead>
      <EmptyState title="Nothing here" />
    </div>
  );
}
