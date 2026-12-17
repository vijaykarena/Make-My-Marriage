import { AccountForm } from "@/modules/auth/account-form";
import { currentUser } from "@/modules/auth/session";
import { redirect } from "next/navigation";
export const metadata = { title: "Create account | Make My Marriage" };
export default async function Page() {
  if (await currentUser()) redirect("/welcome");
  return <AccountForm mode="register" />;
}
