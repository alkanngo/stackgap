"use client";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <button type="button" onClick={() => retry()} className="min-h-11 underline">
        Try again
      </button>
    </main>
  );
}
