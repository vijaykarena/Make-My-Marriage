import { redirect } from "next/navigation";
import { currentUser } from "@/modules/auth/session";
import { WelcomeSession } from "./welcome-session";
export const metadata = { title: "Welcome | Make My Marriage" };
export default async function Welcome() {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  return <WelcomeSession />;
}
