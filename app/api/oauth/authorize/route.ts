import { NextRequest } from "next/server";
import { handleOAuthApprove } from "@/lib/oauth/approve";

/**
 * POST /api/oauth/authorize
 *
 * Delegado en el helper compartido con /api/oauth/consent.
 */
export async function POST(req: NextRequest) {
  return handleOAuthApprove(req, "/oauth/authorize");
}
