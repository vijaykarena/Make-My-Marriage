export const checklist = {
  templateId: "indian-wedding",
  version: 1,
  title: "Indian wedding checklist",
  items: [
    {
      key: "venue",
      title: "Confirm venues and ceremony timings",
      priority: "HIGH",
    },
    {
      key: "guests",
      title: "Prepare the guest list for each ceremony",
      priority: "HIGH",
    },
    {
      key: "invitations",
      title: "Review and send wedding invitations",
      priority: "HIGH",
    },
    {
      key: "catering",
      title: "Confirm catering and dietary requirements",
      priority: "HIGH",
    },
    {
      key: "photography",
      title: "Book the photographer and share the schedule",
      priority: "MEDIUM",
    },
    {
      key: "travel",
      title: "Arrange guest travel and accommodation",
      priority: "MEDIUM",
    },
    {
      key: "outfits",
      title: "Schedule outfit fittings and collect accessories",
      priority: "MEDIUM",
    },
    {
      key: "rituals",
      title: "Confirm rituals and collect puja supplies",
      priority: "MEDIUM",
    },
    { key: "mehendi", title: "Book the Mehendi artist", priority: "MEDIUM" },
    {
      key: "haldi",
      title: "Prepare Haldi supplies and décor",
      priority: "MEDIUM",
    },
    {
      key: "sangeet",
      title: "Plan Sangeet performances and rehearsals",
      priority: "LOW",
    },
    {
      key: "music",
      title: "Confirm music and sound arrangements",
      priority: "MEDIUM",
    },
    {
      key: "gifts",
      title: "Prepare welcome bags and return gifts",
      priority: "LOW",
    },
    {
      key: "vendors",
      title: "Reconfirm vendor arrivals and contact numbers",
      priority: "HIGH",
    },
    {
      key: "payments",
      title: "Review final payments and collect receipts",
      priority: "MEDIUM",
    },
  ],
} as const;
export function templateKey(key: string) {
  return checklist.templateId + ":" + checklist.version + ":" + key;
}
