import { CalendarDays, MapPin, Heart } from "lucide-react";
import { daysUntil, displayDate, initials } from "../utils";
export function WeddingPreview({
  bride,
  groom,
  city,
  date,
  title,
}: {
  bride: string;
  groom: string;
  city: string;
  date: string;
  title: string;
}) {
  const days = date ? daysUntil(date) : null;
  return (
    <aside className="ws-preview" aria-label="Workspace preview">
      <div className="ws-photo">
        <span>Workspace preview</span>
      </div>
      <div className="ws-monogram">
        <span>{initials(bride) || "B"}</span>
        <Heart size={15} />
        <span>{initials(groom) || "G"}</span>
      </div>
      <h2>{title.trim() || "Your wedding"}</h2>
      {(bride.trim() || groom.trim()) && (
        <p>
          {bride.trim() || "Bride"} &amp; {groom.trim() || "Groom"}
        </p>
      )}
      <hr />
      <p>
        <CalendarDays size={17} />
        {date ? displayDate(date) : "Wedding date"}
      </p>
      <p>
        <MapPin size={17} />
        {city.trim() || "Wedding city"}
      </p>
      {days !== null && days >= 0 && (
        <strong>
          {days === 0
            ? "Wedding day"
            : days + " " + (days === 1 ? "day" : "days") + " to go"}
        </strong>
      )}
    </aside>
  );
}
