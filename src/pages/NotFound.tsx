import { ButtonLink, EmptyState, Page } from '../components/ui';

export function NotFound() {
  return (
    <Page title="Page not found">
      <EmptyState title="There is nothing at this address" action={<ButtonLink to="/">Go to the home page</ButtonLink>}>
        The link may be old or mistyped.
      </EmptyState>
    </Page>
  );
}
