import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  HeartHandshake,
  Mail,
  MapPin,
  Plus,
  Users,
  Wallet,
} from "lucide-react";
import { Brand, Header } from "./header";
import { PlannerPreview } from "./planner-preview";
import "./home.css";

const features = [
  {
    icon: CalendarDays,
    name: "Ceremony schedule",
    text: "Put Mehendi, Haldi, Sangeet and every celebration on one timeline, with venues, timings and dress codes.",
  },
  {
    icon: HeartHandshake,
    name: "Family task board",
    text: "Share a checklist with both families. Each person chooses a task and marks it complete when it’s done.",
  },
  {
    icon: Users,
    name: "Guest directory",
    text: "Invite a whole family or one person. See how many people to expect at each ceremony.",
  },
  {
    icon: Wallet,
    name: "Expense tracker",
    text: "Record advances and instalments in rupees. See what you’ve paid and what’s still due.",
  },
  {
    icon: MapPin,
    name: "Vendor shortlist",
    text: "Keep photographers, decorators and caterers together with their quotes, contacts and booking details.",
  },
  {
    icon: Mail,
    name: "Invitations & RSVP",
    text: "Share a personal link or send an email. Guests can respond for each event without creating an account.",
  },
];

const themes = [
  ["Royal Heritage", "evening", "Ananya & Rohan", "Jaipur"],
  ["Floral Elegance", "floral", "Kavya & Dev", "Udaipur"],
  ["Timeless Tradition", "garden", "Naina & Kabir", "New Delhi"],
];
const steps = [
  [
    "Create your wedding",
    "Start with your names, wedding date and city. Add your ceremonies as the plans take shape.",
  ],
  [
    "Bring your families together",
    "Invite your partner as an equal admin and trusted family members as managers.",
  ],
  [
    "Plan and celebrate",
    "Follow the guest list, share tasks and track expenses. Save your photos and records before the workspace expires.",
  ],
];
const questions = [
  [
    "Is Make My Marriage free?",
    "Yes. There are no subscriptions. Email invitations are subject to sending limits, and each wedding has a shared 250 MB allowance for photos and other files.",
  ],
  [
    "Can my partner and family help plan?",
    "Both partners have equal admin access. Invited managers can claim tasks and help manage events, guests, photos and expenses. Only invite people you trust with these details.",
  ],
  [
    "Do guests need an account?",
    "No. Their personal link shows only the events they’re invited to. They can submit one final RSVP with an attendance count for each event. They can revisit the link, and a wedding admin or manager can record corrections.",
  ],
  [
    "What can people see on our wedding website?",
    "Publishing makes every non-cancelled ceremony, including its venue and time, public. Attendance is by invitation only. Private guest lists, RSVPs and expenses stay in your workspace.",
  ],
  [
    "Can we track vendor payments?",
    "Yes. Record advances and instalments against an expense to see the remaining balance for each vendor. The planner does not transfer money.",
  ],
  [
    "Who can see the photos guests upload?",
    "Uploads are visible to the uploader and moderators until approved. All invited guests can see approved photos. Only an admin can select approved photos to appear on your public site.",
  ],
  [
    "What happens after the wedding?",
    "Your wedding workspace, website, invitations and gallery expire seven days after the last non-cancelled event. Wedding data is then deleted. Export guest, task and expense records and download your photos beforehand. Your personal account stays available.",
  ],
];
function PlannerLink() {
  return (
    <Link className="action" href="#planner">
      Preview the Planner <ArrowRight size={18} />
    </Link>
  );
}
export default function Home() {
  return (
    <div className="home" id="home">
      <Link href="#main" className="skip">
        Skip to content
      </Link>
      <Header />
      <main id="main">
        <section className="hero">
          <picture>
            <source
              media="(max-aspect-ratio: 4/5)"
              srcSet="/home/mandap-mobile.webp"
            />
            <Image
              src="/home/mandap.webp"
              alt=""
              fill
              fetchPriority="high"
              loading="eager"
              unoptimized
            />
          </picture>
          <div className="hero-content">
            <p className="eyebrow">Every detail. Every moment. Together.</p>
            <h1>
              A beautiful wedding
              <br />
              begins with <em>a beautiful plan.</em>
            </h1>
            <p className="lede">
              From the first ceremony to the final celebration, plan your Indian
              wedding together with the people you love.
            </p>
            <div className="actions">
              <PlannerLink />
              <Link className="action outline-action" href="#features">
                Explore Features
              </Link>
            </div>
            <p className="reassurance">
              Free to use <span>·</span> No subscriptions <span>·</span>{" "}
              <strong>Made for Indian weddings</strong>
            </p>
          </div>
          <Link className="scroll-cue" href="#planner">
            Scroll <ChevronDown size={21} strokeWidth={1.4} />
          </Link>
        </section>
        <section id="planner" className="wrap section split">
          <div>
            <p className="eyebrow">Your shared workspace</p>
            <h2>
              Less wedding chaos.
              <br />
              <em>More beautiful moments.</em>
            </h2>
            <p>
              From the guest count at the Sangeet to the final payment for the
              mandap, both families can follow the same plan.
            </p>
            <p className="hint">
              Explore Ananya and Rohan’s sample wedding. Select a category to
              see the details.
            </p>
          </div>
          <PlannerPreview />
        </section>
        <section id="features" className="tinted">
          <div className="wrap section centered">
            <p className="eyebrow">Everything you need</p>
            <h2>
              One place for <em>every detail.</em>
            </h2>
            <div className="feature-grid">
              {features.map(({ icon: Icon, name, text }) => (
                <article key={name}>
                  <Icon size={29} strokeWidth={1.45} />
                  <h3>{name}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="wrap section split family">
          <Image
            src="/home/stationery.webp"
            alt="Wedding invitations, gold rings and a bouquet of blush roses"
            width={740}
            height={520}
            sizes="(max-width: 850px) 90vw, 44vw"
          />
          <div>
            <p className="eyebrow">Better together</p>
            <h2>
              Share the work.
              <br />
              <em>Share the joy.</em>
            </h2>
            <p>
              You and your partner plan as equals. Invite trusted family members
              to help, then let each person choose a responsibility. Everyone
              can see who’s bringing the garlands and what’s still open.
            </p>
            <Link className="text-link" href="#how-it-works">
              See how it works <ArrowRight size={17} />
            </Link>
          </div>
        </section>
        <section id="wedding-websites" className="tinted">
          <div className="wrap section centered">
            <p className="eyebrow">Wedding websites</p>
            <h2>
              A celebration <em>that feels like you.</em>
            </h2>
            <p>
              Choose a theme for your public website. Share your story, venues
              and full celebration schedule in one link.
            </p>
            <div className="themes">
              {themes.map(([name, image, couple, city]) => (
                <figure key={name}>
                  <div>
                    <Image
                      src={"/home/" + image + ".webp"}
                      alt=""
                      fill
                      sizes="(max-width: 700px) 90vw, 31vw"
                    />
                    <span>
                      {couple}
                      <small>{city}</small>
                    </span>
                  </div>
                  <figcaption>{name}</figcaption>
                </figure>
              ))}
            </div>
            <p className="private">
              <Mail size={22} aria-hidden="true" />{" "}
              <strong>Personal invitations stay separate.</strong> Guests see
              only their invited events on their RSVP link.
            </p>
          </div>
        </section>
        <section className="wrap section split gallery">
          <div>
            <p className="eyebrow">Wedding gallery</p>
            <h2>
              Every little moment.
              <br />
              <em>Every beautiful memory.</em>
            </h2>
            <p>
              Bring everyone’s photos together in event albums. You or a family
              manager review uploads before other guests see them. You choose
              which approved photos go on your public site.
            </p>
            <p className="hint">
              Download your favourites before the gallery expires seven days
              after your final event.
            </p>
          </div>
          <div className="collage">
            {[
              ["reception", "Candlelit wedding dinner"],
              ["rings", "Wedding bands on ivory stationery"],
              ["sangeet", "A glasshouse filled with chandeliers"],
              ["arch", "Ceremony arch framed by roses"],
            ].map(([image, alt]) => (
              <div key={image}>
                <Image
                  src={"/home/" + image + ".webp"}
                  alt={alt}
                  fill
                  sizes="(max-width: 850px) 43vw, 24vw"
                />
              </div>
            ))}
          </div>
        </section>
        <section className="steps" id="how-it-works">
          <div className="wrap section centered">
            <p className="eyebrow">How it works</p>
            <h2>
              Three steps to <em>your big day.</em>
            </h2>
            <ol>
              {steps.map(([title, description], i) => (
                <li key={title}>
                  <span>0{i + 1}</span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
            <PlannerLink />
          </div>
        </section>
        <section className="wrap section faq" id="faq">
          <div>
            <p className="eyebrow">FAQ</p>
            <h2>
              A little <em>more clarity.</em>
            </h2>
          </div>
          <div>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus size={20} aria-hidden="true" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="closing centered">
          <Image alt="" src="/home/arch.webp" fill sizes="100vw" />
          <div className="wrap section">
            <h2>
              Beautiful beginnings deserve <em>beautiful planning.</em>
            </h2>
            <PlannerLink />
          </div>
        </section>
      </main>
      <footer className="wrap">
        <Brand />
        <Link href="#features">Features</Link>
        <Link href="#how-it-works">How It Works</Link>
        <Link href="#faq">FAQ</Link>
        <Link href="#home">Back to top ↑</Link>
      </footer>
    </div>
  );
}
