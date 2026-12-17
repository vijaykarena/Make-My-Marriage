import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { WeddingForm } from "@/modules/wedding/components/wedding-form";
import { Expired } from "@/modules/wedding/components/wedding-summary";
import { today } from "@/modules/wedding/utils";
export const metadata = { title: "Wedding details | Make My Marriage" };
export default async function Details() {
  const { accountId, name, expired } = await workspacePage("setup");
  return (
    <WorkspaceSession accountId={accountId}>
      {expired ? (
        <Expired />
      ) : (
        <main className="ws-details">
          <ol className="ws-progress" aria-label="Wedding setup">
            {[
              "Wedding details",
              "Personalize",
              "Your partner",
              "Ceremonies",
              "Starter checklist",
              "Your family",
            ].map((step, i) => (
              <li key={step} aria-current={i === 0 ? "step" : undefined}>
                <span>{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <WeddingForm
            accountId={accountId}
            name={name}
            minimumDate={today()}
          />
        </main>
      )}
    </WorkspaceSession>
  );
}
