import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import Link from "next/link";
import { ArrowRight, MailOpen, HeartHandshake } from "lucide-react";
import { firstName } from "@/modules/wedding/utils";
import { workspacePage } from "@/modules/wedding/access";
import { Expired } from "@/modules/wedding/components/wedding-summary";
export const metadata = { title: "Welcome | Make My Marriage" };
export default async function Welcome() {
  const { accountId, name, expired } = await workspacePage("setup");
  return (
    <WorkspaceSession accountId={accountId}>
      {expired ? (
        <Expired />
      ) : (
        <main className="ws-welcome">
          <p className="ws-kicker">Welcome, {firstName(name)}</p>
          <h1>
            Every beautiful beginning <em>starts here.</em>
          </h1>
          <p>
            Let’s bring your wedding journey together, one beautiful detail at a
            time.
          </p>
          <div className="ws-options">
            <section className="ws-create">
              <div className="ws-arch" aria-hidden="true" />
              <div>
                <span className="ws-symbol">
                  <HeartHandshake />
                </span>
                <p className="ws-kicker">For the couple</p>
                <h2>Let’s plan our wedding.</h2>
                <p>
                  Create a private space for you, your partner and both your
                  families.
                </p>
                <Link href="/onboarding/wedding-details" className="ws-primary">
                  Create Our Wedding <ArrowRight size={18} />
                </Link>
              </div>
            </section>
            <section className="ws-invite">
              <span className="ws-symbol">
                <MailOpen />
              </span>
              <p className="ws-kicker">For partners &amp; family</p>
              <h2>I’ve been invited.</h2>
              <p>
                Joining a wedding by invitation is coming soon. You’ll use the
                secure link sent by the couple.
              </p>
            </section>
          </div>
        </main>
      )}
    </WorkspaceSession>
  );
}
