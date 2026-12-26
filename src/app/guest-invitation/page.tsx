import { GuestInvitationPage } from "@/modules/invitations/guest-page";
import "./invitation.css";
export const metadata = {
  title: "Wedding invitation | Make My Marriage",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function Page() {
  return <GuestInvitationPage />;
}
