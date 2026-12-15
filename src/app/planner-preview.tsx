"use client";
import { useState } from "react";
import { CalendarDays, CheckCircle2, Users, Wallet } from "lucide-react";

const sections = [
  {
    title: "Ceremonies",
    total: "6 events",
    icon: CalendarDays,
    info: "Upcoming ceremonies",
    rows: [
      ["26 Jan", "Mehendi · Courtyard Lawn", "1:00 PM"],
      ["27 Jan", "Haldi · Poolside", "10:00 AM"],
      ["27 Jan", "Sangeet · Glass Hall", "7:30 PM"],
      ["28 Jan", "Wedding · Garden Pavilion", "5:00 PM"],
    ],
  },
  {
    title: "Guests",
    total: "350 invited",
    icon: Users,
    info: "Wedding attendance",
    rows: [
      ["230", "Guests attending", "Confirmed"],
      ["20", "Guests unable to attend", "Declined"],
      ["100", "Awaiting a response", "Pending"],
    ],
  },
  {
    title: "Tasks",
    total: "28 of 40",
    icon: CheckCircle2,
    info: "Family task board",
    rows: [
      ["Rohan", "Book the photographer", "Completed"],
      ["Seema", "Choose mandap flowers", "In progress"],
      ["Amit", "Send invitations", "In progress"],
      ["Open", "Collect the garlands", "Available"],
    ],
  },
  {
    title: "Expenses",
    total: "₹4,85,000",
    icon: Wallet,
    info: "Recorded expenses",
    rows: [
      ["Venue", "Garden Pavilion", "₹2,50,000"],
      ["Catering", "Dinner and refreshments", "₹1,70,000"],
      ["Décor", "Flowers and lighting", "₹65,000"],
      ["Balance", "₹3,10,000 paid", "₹1,75,000 due"],
    ],
  },
];

export function PlannerPreview() {
  const [active, setActive] = useState(0);
  const current = sections[active];
  return (
    <div className="planner">
      <div className="couple">
        <div>
          <h3>
            Ananya <i>&amp;</i> Rohan
          </h3>
          <p>Jaipur · 28 January 2027</p>
        </div>
        <span>Sample wedding</span>
      </div>
      <div
        className="metrics"
        role="group"
        aria-label="Preview a planning section"
      >
        {sections.map(({ title, total, icon: Icon }, i) => (
          <button
            key={title}
            aria-pressed={i === active}
            onClick={() => setActive(i)}
          >
            <Icon size={20} />
            {title}
            <strong>{total}</strong>
          </button>
        ))}
      </div>
      <div className="records" aria-live="polite">
        <h4>{current.info}</h4>
        {current.rows.map(([tag, item, detail]) => (
          <div key={item}>
            <b>{tag}</b>
            <span>{item}</span>
            <strong>{detail}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
