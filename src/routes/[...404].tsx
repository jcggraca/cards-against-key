import { Title } from '@solidjs/meta';
import type { RouteDefinition } from '@solidjs/router';
import { httpStatus } from '@solidjs/web';

import { BlackCard } from '../components/Cards';
import { paths } from '../router';

// The catch-all route. httpStatus() sets the response status during SSR.
export const route = {
  preload: () => httpStatus(404),
} satisfies RouteDefinition;

export default function NotFound() {
  return (
    <main id="main" class="container not-found">
      <Title>Not Found</Title>
      <h1 class="visually-hidden">Page not found</h1>
      <BlackCard blackCard={{ text: 'This page is ____.', pick: 1 }} fill={['Not found']} />
      <p>
        <a class="link" href={paths()}>
          Go back to the start
        </a>
      </p>
    </main>
  );
}
