import { listInvitations } from "@/modules/wedding/partner-invitations/lists";
import { create } from "@/modules/wedding/partner-invitations/handlers";
export const GET = listInvitations;
export const POST = create;
