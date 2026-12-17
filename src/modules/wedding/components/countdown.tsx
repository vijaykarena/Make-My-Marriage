"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { daysUntil } from "../utils";
export function Countdown({
  initial,
  date,
  expires,
}: {
  initial: number;
  date: string;
  expires: number;
}) {
  const [days, setDays] = useState(initial);
  const router = useRouter();
  useEffect(() => {
    function update() {
      if (Date.now() >= expires) router.refresh();
      else setDays(daysUntil(date));
    }
    const timer = setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [date, expires, router]);
  if (days < 0)
    return (
      <strong>
        Married for {Math.abs(days)} {days === -1 ? "day" : "days"}
      </strong>
    );
  if (days === 0) return <strong>Today is your wedding day!</strong>;
  return (
    <strong>
      {days} {days === 1 ? "day" : "days"} to go
    </strong>
  );
}
