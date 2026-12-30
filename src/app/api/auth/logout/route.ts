import { after } from "next/server";
import { createLogoutResponse } from "@/lib/server/auth/auth-service";
import { getAuthConfig } from "@/lib/server/auth/config";

export const runtime = "nodejs";

export function POST(request: Request) {
  return createLogoutResponse(request, getAuthConfig(), after);
}
