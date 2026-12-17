import { AccountForm } from "@/modules/auth/account-form";
export const metadata = { title: "Resend verification | Make My Marriage" };
export default function Page() {
  return <AccountForm mode="resend-verification" />;
}
