"use client";

// The server does not know the visitor's time zone until one is saved in Settings. When it is already another
// day where they are, this adds the browser's zone to the address, so the calendar opens on their today.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { todayInZone } from "@/lib/todayInZone";

export default function LocalToday({ serverToday }: { serverToday: string }) {
  const router = useRouter();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || todayInZone(zone) === serverToday) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("tz")) return;
    params.set("tz", zone);
    router.replace(`${window.location.pathname}?${params}${window.location.hash}`, { scroll: false });
  }, [router, serverToday]);
  return null;
}
