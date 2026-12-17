import NextAuth from "next-auth";
import { options } from "@/modules/auth/session";
const handler = NextAuth(options);
export { handler as GET, handler as POST };
