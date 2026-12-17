"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { weddingForm, type WeddingInput } from "../schema";
import { suggestedTitle } from "../utils";
import { WeddingPreview } from "./wedding-preview";

type Props = { accountId: string; name: string; minimumDate: string };
export function WeddingForm(props: Props) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <DetailsForm {...props} />
    </QueryClientProvider>
  );
}

class AccountChanged extends Error {}
async function saveWedding({
  body,
  key,
  accountId,
}: {
  body: string;
  key: string;
  accountId: string;
}) {
  const response = await fetch("/api/v1/weddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      "X-Expected-Account-Id": accountId,
    },
    body,
  });
  if (response.status === 201) return;
  const result = await response.json();
  if (result.error?.code === "ACCOUNT_CHANGED") throw new AccountChanged();
  if (result.error?.code === "ACTIVE_MEMBERSHIP_EXISTS") return;
  if (response.status === 401)
    throw new Error("Please sign in again to continue.");
  if (response.status === 422)
    throw new Error("Check your details and choose today or a future date.");
  if (response.status === 429)
    throw new Error("Too many attempts. Please try again later.");
  throw new Error("We couldn't create your wedding. Please try again.");
}

function DetailsForm({ accountId, name, minimumDate }: Props) {
  const { update } = useSession();
  const router = useRouter();
  const [custom, setCustom] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<WeddingInput>({
    resolver: zodResolver(weddingForm),
    defaultValues: {
      bride: { name: "" },
      groom: { name: "" },
      city: "",
      title: "",
      primaryDate: "",
    },
  });
  const values = useWatch({ control });
  const save = useMutation({
    mutationFn: saveWedding,
    retry: false,
    onError(error) {
      if (error instanceof AccountChanged) {
        void update();
        router.refresh();
      }
    },
    onSuccess: () => {
      router.replace("/dashboard");
      router.refresh();
    },
  });
  function submit(data: WeddingInput) {
    const body = JSON.stringify(data);
    const key =
      save.variables?.body === body ? save.variables.key : crypto.randomUUID();
    save.mutate({ body, key, accountId });
  }
  function suggest() {
    setValue(
      "title",
      suggestedTitle(getValues("bride.name"), getValues("groom.name")),
      { shouldValidate: !!errors.title },
    );
  }
  const [filled, setFilled] = useState<WeddingInput["partner"] | null>(null);
  function choose(partner: WeddingInput["partner"]) {
    const old = filled;
    if (old && old !== partner) {
      setValue(`${old}.name`, "");
      setFilled(null);
    }
    if (!getValues(partner).name) {
      setValue(`${partner}.name`, name, { shouldValidate: true });
      setFilled(partner);
    }
    if (!custom) suggest();
  }

  if (save.error instanceof AccountChanged)
    return <p role="status">Refreshing your account…</p>;
  return (
    <div className="ws-grid">
      <form onSubmit={handleSubmit(submit)} noValidate method="post">
        <p className="ws-kicker">Step 1 of 6 · Required</p>
        <h1>
          Tell us about your <em>beautiful day.</em>
        </h1>
        <p>Every unforgettable celebration begins with a few little details.</p>
        <fieldset>
          <legend>Which partner are you?</legend>
          <div className="ws-pair">
            {(["bride", "groom"] as const).map((side) => (
              <label key={side} className="ws-choice">
                <input
                  type="radio"
                  value={side}
                  {...register("partner", {
                    onChange: () => choose(getValues("partner")),
                  })}
                />
                {side === "bride" ? "Bride" : "Groom"}
              </label>
            ))}
          </div>
          <ErrorText message={errors.partner?.message} />
        </fieldset>
        <div className="ws-pair">
          {(["bride", "groom"] as const).map((side) => (
            <label key={side}>
              {side === "bride" ? "Bride’s name" : "Groom’s name"}
              <input
                maxLength={120}
                autoComplete="off"
                {...register(`${side}.name`, {
                  onChange: () => {
                    if (filled === side) setFilled(null);
                    if (!custom) suggest();
                  },
                })}
              />
              <ErrorText message={errors[side]?.name?.message} />
            </label>
          ))}
        </div>
        <div className="ws-title">
          <label htmlFor="title">Wedding title</label>
          {custom && (
            <button
              type="button"
              onClick={() => {
                setCustom(false);
                suggest();
              }}
            >
              Use suggested title
            </button>
          )}
        </div>
        <input
          id="title"
          maxLength={160}
          placeholder="Your names will appear here"
          {...register("title", { onChange: () => setCustom(true) })}
        />
        <ErrorText message={errors.title?.message} />
        <div className="ws-pair">
          <label>
            Wedding date
            <input
              type="date"
              min={minimumDate}
              max="9999-12-31"
              {...register("primaryDate")}
            />
            <ErrorText message={errors.primaryDate?.message} />
          </label>
          <label>
            Wedding city or location
            <input
              maxLength={120}
              placeholder="City, State"
              {...register("city")}
            />
            <ErrorText message={errors.city?.message} />
          </label>
        </div>
        {save.error && (
          <p role="alert">
            {save.error instanceof TypeError
              ? "Check your connection and try again."
              : save.error.message}{" "}
            {save.error.message.includes("sign in") && (
              <Link href="/sign-in">Sign in</Link>
            )}
          </p>
        )}
        <button
          className="ws-primary"
          disabled={save.isPending || save.isSuccess}
        >
          {save.isPending || save.isSuccess
            ? "Creating wedding…"
            : "Create Wedding & Continue"}{" "}
          <ArrowRight size={18} />
        </button>
        <small>
          <LockKeyhole size={15} /> Your wedding workspace is private. Dates
          follow India time.
        </small>
      </form>
      <WeddingPreview
        bride={values.bride?.name ?? ""}
        groom={values.groom?.name ?? ""}
        title={values.title ?? ""}
        city={values.city ?? ""}
        date={values.primaryDate ?? ""}
      />
    </div>
  );
}
function ErrorText({ message }: { message?: string }) {
  return message ? <span role="alert">{message}</span> : null;
}
