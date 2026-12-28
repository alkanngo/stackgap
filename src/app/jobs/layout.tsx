import { OwnStackGuard } from "@/components/jobs/own-stack";

export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return <OwnStackGuard>{children}</OwnStackGuard>;
}
