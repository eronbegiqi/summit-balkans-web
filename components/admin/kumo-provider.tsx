'use client';

import { forwardRef } from 'react';
import NextLink from 'next/link';
import { LinkProvider, TooltipProvider, type LinkComponentProps } from '@cloudflare/kumo';

/** Routes every Kumo link (Link, LinkButton, Sidebar items…) through next/link. */
const AppLink = forwardRef<HTMLAnchorElement, LinkComponentProps>(function AppLink(
  { href, to, ...rest },
  ref
) {
  const target = href ?? to ?? '#';
  // External, hash and mailto links don't need client-side routing.
  if (/^(https?:|mailto:|tel:|#)/.test(target) || rest.target === '_blank') {
    return <a ref={ref} href={target} {...rest} />;
  }
  return <NextLink ref={ref} href={target} {...rest} />;
});

export function KumoProvider({ children }: { children: React.ReactNode }) {
  return (
    <LinkProvider component={AppLink}>
      <TooltipProvider>{children}</TooltipProvider>
    </LinkProvider>
  );
}
