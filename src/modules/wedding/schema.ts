import { z } from "zod";
import { today } from "./utils";
const person = z.strictObject({
  name: z.string().trim().min(1, "Enter a name.").max(120),
});
export const weddingInput = z.strictObject({
  partner: z.enum(["bride", "groom"], { error: "Choose Bride or Groom." }),
  bride: person,
  groom: person,
  title: z
    .string()
    .trim()
    .min(1, "Enter a wedding title.")
    .max(160, "Shorten the title to 160 characters."),
  primaryDate: z.iso.date("Choose a valid wedding date."),
  city: z.string().trim().min(1, "Enter the wedding city.").max(120),
});
export const weddingForm = weddingInput.refine(
  (input) => input.primaryDate >= today(),
  { path: ["primaryDate"], message: "Choose today or a future date." },
);
export type WeddingInput = z.infer<typeof weddingInput>;
