import { AccountForm } from "@/modules/auth/account-form";
export const metadata = { title: "Reset password | Make My Marriage" };
export default function Page() {
  return <AccountForm mode="reset-password" />;
}
