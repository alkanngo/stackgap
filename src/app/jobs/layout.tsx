import { JobsProviders } from "@/components/jobs/providers";
import { OwnStackGuard } from "@/components/jobs/own-stack";

export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return (
    <JobsProviders>
      <OwnStackGuard />
      {children}
    </JobsProviders>
  );
}
