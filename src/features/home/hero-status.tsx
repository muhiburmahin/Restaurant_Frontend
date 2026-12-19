"use client";
import { useEffect, useState } from "react";
import { SampleBadge } from "@/components/ui/misc";
import { formatMinutes, isVenueOpen, zonedClock } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Hero open/closed strip (batch 51). The home page is statically
 * prerendered, so a server-computed "Open now" froze at build time;
 * this refreshes on mount and every minute against the restaurant
 * wall clock. Initial state comes from the server render, so hydration
 * matches and the correction lands immediately after.
 */
export function HeroStatus({
  venues, kitchenCloseTime, walkInWaitMinutes, initialOpen, initialMonday,
}: {
  venues: string[];
  kitchenCloseTime: string;
  walkInWaitMinutes: number;
  initialOpen: boolean;
  initialMonday: boolean;
}) {
  const [state, setState] = useState({ open: initialOpen, monday: initialMonday });
  useEffect(() => {
    const update = () => {
      const clock = zonedClock();
      setState({
        open: isVenueOpen(venues[clock.weekdayIndex] ?? "Closed", clock.minutes) === true,
        monday: clock.weekdayIndex === 0,
      });
    };
    update();
    const t = setInterval(update, 60_000);
    return () => clearInterval(t);
  }, [venues]);

  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] font-medium text-on-dark">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden className={cn("size-2.5 rounded-full", state.open ? "bg-success" : "bg-error")} />
        {state.monday ? "Closed Mondays" : state.open ? "Open now" : "Closed right now"}
      </span>
      <span className="whitespace-nowrap">
        <span aria-hidden className="mr-3 text-on-dark/50">·</span>
        Kitchen until {kitchenCloseTime}
      </span>
      <span className="whitespace-nowrap">
        <span aria-hidden className="mr-3 text-on-dark/50">·</span>
        Walk-in wait ~{formatMinutes(walkInWaitMinutes)}
      </span>
      <SampleBadge />
    </div>
  );
}
