import {
  CalendarDays,
  ListChecks,
  Users,
  Mail,
  Wallet,
  Store,
  Globe2,
  Images,
  UsersRound,
  Settings,
  type LucideIcon,
} from "lucide-react";

type Feature = {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  total: string;
  detail: string;
  rows: [string, string][];
};

// These examples are only rendered in the sample wedding.
export const features: Feature[] = [
  {
    id: "events",
    name: "Events",
    icon: CalendarDays,
    description: "Plan ceremonies, venues and timings in a shared calendar.",
    total: "6 events",
    detail: "5 upcoming · 1 completed",
    rows: [
      ["Engagement", "20 Dec · Completed"],
      ["Mehendi", "12 Feb · 4 PM · Garden Pavilion"],
      ["Haldi", "13 Feb · 10 AM · Family residence"],
      ["Sangeet", "13 Feb · 7 PM · Grand Ballroom"],
      ["Wedding", "14 Feb · 7 PM · Grand Garden"],
      ["Reception", "15 Feb · 6 PM · Grand Ballroom"],
    ],
  },
  {
    id: "tasks",
    name: "Tasks",
    icon: ListChecks,
    description:
      "Share a checklist, assign responsibilities and track deadlines.",
    total: "28 of 40",
    detail: "70% complete · 3 overdue",
    rows: [
      ["Confirm venue decoration", "Available · Overdue"],
      ["Finalize photographer", "Riya · Due 5 Jan"],
      ["Arrange guest transport", "Aarav · Due 8 Jan"],
      ["Book the caterer", "Completed"],
    ],
  },
  {
    id: "guests",
    name: "Guests",
    icon: Users,
    description:
      "Organize households and choose which ceremonies each guest attends.",
    total: "350 guests",
    detail: "120 invitation groups",
    rows: [
      ["Mehta family", "5 guests · Wedding and reception"],
      ["Shah family", "4 guests · All ceremonies"],
      ["Priya Desai", "1 guest · Sangeet and wedding"],
    ],
  },
  {
    id: "expenses",
    name: "Expenses",
    icon: Wallet,
    description: "Track costs, instalments and outstanding payments.",
    total: "₹4,85,000",
    detail: "₹3,20,000 paid · ₹1,65,000 due",
    rows: [
      ["Venue", "₹2,50,000 · ₹2,00,000 paid"],
      ["Catering", "₹1,70,000 · ₹1,00,000 paid"],
      ["Décor", "₹65,000 · ₹20,000 paid"],
    ],
  },
  {
    id: "invitations",
    name: "Invitations & RSVP",
    icon: Mail,
    description:
      "Send guest invitations and track attendance for each ceremony.",
    total: "90 of 120",
    detail: "Groups responded",
    rows: [
      ["Wedding", "230 attending · 85 pending"],
      ["Sangeet", "180 attending · 45 pending"],
      ["Reception", "210 attending · 70 pending"],
    ],
  },
  {
    id: "vendors",
    name: "Vendors",
    icon: Store,
    description: "Compare quotes and keep track of vendor bookings.",
    total: "12 vendors",
    detail: "5 booked · 3 contacted · 4 shortlisted",
    rows: [
      ["The Grand Garden", "Venue · Booked"],
      ["Bloom & Co.", "Décor · Contacted"],
      ["EverAfter Photography", "Photography · Shortlisted"],
    ],
  },
  {
    id: "website",
    name: "Wedding website",
    icon: Globe2,
    description: "Share your story, ceremony schedule and selected photos.",
    total: "Draft",
    detail: "Floral Elegance theme",
    rows: [
      ["Riya & Aarav", "14 February 2027 · Ahmedabad"],
      ["Our story", "From college friends to lifelong partners"],
      ["Celebrations", "5 upcoming ceremonies"],
    ],
  },
  {
    id: "gallery",
    name: "Photo gallery",
    icon: Images,
    description: "Collect photos by ceremony and review guest contributions.",
    total: "64 approved",
    detail: "8 awaiting review",
    rows: [
      ["Engagement", "48 approved photos"],
      ["Pre-wedding shoot", "16 approved photos"],
      ["Pending review", "8 guest photos"],
    ],
  },
  {
    id: "team",
    name: "Family & team",
    icon: UsersRound,
    description: "Invite family managers and see how everyone is helping.",
    total: "6 members",
    detail: "2 administrators · 4 managers",
    rows: [
      ["Riya Patel", "Administrator"],
      ["Aarav Shah", "Administrator"],
      ["Ananya Patel", "Manager · 4 tasks completed"],
      ["Meera Patel", "Manager · 3 tasks completed"],
      ["Rajesh Shah", "Manager · 2 tasks completed"],
      ["Vikram Shah", "Manager · 2 tasks completed"],
    ],
  },
  {
    id: "settings",
    name: "Wedding settings",
    icon: Settings,
    description: "Update wedding details, cover photos and workspace settings.",
    total: "Riya & Aarav",
    detail: "14 February 2027 · Ahmedabad",
    rows: [
      ["Wedding title", "Riya & Aarav’s Wedding"],
      ["Wedding date", "14 February 2027"],
      ["City", "Ahmedabad, Gujarat"],
      ["Workspace expiry", "22 February 2027 · After the reception"],
    ],
  },
];
