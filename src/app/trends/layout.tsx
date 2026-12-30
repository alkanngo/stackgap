import { OwnStackGuard } from "@/components/jobs/own-stack";

/** The dots that mark skills are the visitor's: the example's never show as theirs. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <OwnStackGuard>{children}</OwnStackGuard>;
}
