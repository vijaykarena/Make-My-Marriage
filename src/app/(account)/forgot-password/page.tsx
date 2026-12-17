import { AccountForm } from "@/modules/auth/account-form";
export const metadata = { title: "Forgot password | Make My Marriage" };
export default function Page() {
  return <AccountForm mode="forgot-password" />;
}
