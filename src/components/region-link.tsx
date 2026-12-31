"use client";

import Link from "next/link";
import { Suspense, type ComponentProps } from "react";
import { withRegion } from "./region-href";
import { useRegion } from "./use-region";

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

/** A link between the pages a region applies to: it takes the region of this address along. */
export function RegionLink(props: Props) {
  // A page that is built ahead has no query yet: there the link stands as written.
  return (
    <Suspense fallback={<Link {...props} />}>
      <Kept {...props} />
    </Suspense>
  );
}

function Kept({ href, ...props }: Props) {
  const [region] = useRegion();
  return <Link {...props} href={withRegion(href, region)} />;
}
