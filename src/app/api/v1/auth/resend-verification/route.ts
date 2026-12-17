import { handleAuthRequest } from "@/modules/auth/handle-request";

export function POST(request: Request) {
  return handleAuthRequest(request, "resend-verification");
}
