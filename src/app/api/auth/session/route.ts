import { createSessionResponse } from "@/lib/server/auth/auth-service";
import { getAuthConfig } from "@/lib/server/auth/config";

export const runtime = "nodejs";

export function GET(request: Request) {
  return createSessionResponse(request, getAuthConfig());
}
