"use client";

import { Failure } from "@/components/docs/failure";

export default function ErrorPage(props: { error: unknown; retry: () => void }) {
  return <Failure {...props} />;
}
