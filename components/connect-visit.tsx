"use client";

import { useEffect } from "react";

// Run only on a mounted coupon page. Prefetched RSC responses aren't visits.
export function ConnectVisit({
  coupon,
  visit,
  channel,
}: {
  coupon: string;
  visit: string;
  channel: string;
}) {
  useEffect(() => {
    void fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        event: "visit",
        coupon_id: coupon,
        visit,
        channel,
      }),
    }).catch(() => {});
  }, [coupon, visit, channel]);
  return null;
}
