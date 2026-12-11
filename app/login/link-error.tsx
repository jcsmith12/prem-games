"use client";

import { useSearchParams } from "next/navigation";

export function LinkError() {
  const params = useSearchParams();
  if (params.get("error") !== "link") return null;
  return (
    <p role="alert" className="rounded-btn border-line text-text mt-6 border px-4 py-3 text-sm">
      That sign-in link didn&apos;t work. It may have expired or already been used, so send a new
      one below and open it on the same phone or computer.
    </p>
  );
}
