import { NextRequest } from "next/server";
import { handleOAuthApprove } from "@/lib/oauth/approve";

/**
 * POST /api/oauth/consent
 *
 * Delegado en el helper compartido con /api/oauth/authorize.
 */
export async function POST(req: NextRequest) {
  return handleOAuthApprove(req, "/oauth/consent");
}
