import { createLoginResponse } from "@/lib/server/auth/auth-service";
import { getAuthConfig } from "@/lib/server/auth/config";

export const runtime = "nodejs";

export function POST(request: Request) {
  return createLoginResponse(request, getAuthConfig());
}
