import { redirect } from "next/navigation";
import { currentUser } from "@/modules/auth/session";
import { findWorkspace, WeddingError } from "./service";

export async function workspacePage(destination: "setup" | "dashboard") {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  try {
    const workspace = await findWorkspace(user.id);
    if (destination === "setup" && workspace) redirect("/dashboard");
    if (destination === "dashboard" && !workspace) redirect("/welcome");
    return { accountId: user.id, name: user.name ?? "", workspace };
  } catch (error) {
    if (error instanceof WeddingError && error.status === 410)
      return {
        accountId: user.id,
        name: user.name ?? "",
        workspace: null,
        expired: true,
      };
    throw error;
  }
}
