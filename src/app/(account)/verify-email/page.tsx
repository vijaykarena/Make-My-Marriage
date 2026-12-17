import { AccountForm } from "@/modules/auth/account-form";
export const metadata = { title: "Verify email | Make My Marriage" };
export default function Page() {
  return <AccountForm mode="verify-email" />;
}
