import { connection } from "next/server";

import { publicConfig } from "@/lib/providers";

export async function GET() {
  // Read at request time so provider/settings changes are picked up without a
  // rebuild.
  await connection();

  return Response.json(publicConfig());
}
