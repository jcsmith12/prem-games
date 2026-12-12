"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** While games are live, re-fetch the page every minute so scores tick over. */
export function LiveRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
