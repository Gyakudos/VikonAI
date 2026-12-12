import { connection } from "next/server";

import { Studio } from "@/components/studio";
import { publicConfig } from "@/lib/providers";

// This route reads runtime settings (active provider and key status), so it may
// block briefly instead of being prerendered.
export const instant = false;

export default async function Home() {
  // Render per request so provider/key changes reflect immediately.
  await connection();

  return <Studio initialConfig={publicConfig()} />;
}
