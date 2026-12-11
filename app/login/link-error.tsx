"use client";

import { useSearchParams } from "next/navigation";

export function LinkError() {
  const params = useSearchParams();
  if (params.get("error") !== "link") return null;
  const reason = params.get("reason");
  return (
    <p role="alert" className="rounded-btn border-line text-text mt-6 border px-4 py-3 text-sm">
      That sign-in link didn&apos;t work. It may have expired or already been used, so send a new
      one below.
      {reason ? <span className="text-muted mt-1 block text-xs">Reason: {reason}</span> : null}
    </p>
  );
}
