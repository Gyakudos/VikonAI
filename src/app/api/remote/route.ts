import { connection } from "next/server";

import { RequestError, jsonError } from "@/lib/api";
import { remoteInfo } from "@/lib/remote";
import { readRemoteSetting, saveRemoteSetting } from "@/lib/settings";

export async function GET() {
  await connection();
  return Response.json(await remoteInfo());
}

export async function PUT(request: Request) {
  await connection();

  try {
    const before = readRemoteSetting();
    if (before.envOverride) {
      throw new RequestError(
        "VIKON_REMOTE / VIKON_PORT are set in the environment, so mobile access can't be changed here.",
        409,
        "env_override",
      );
    }

    const payload = await request.json().catch(() => null);
    if (
      typeof payload !== "object" ||
      payload === null ||
      Array.isArray(payload)
    ) {
      throw new RequestError("Request body must be a JSON object.");
    }

    const body = payload as Record<string, unknown>;
    if (typeof body.enabled !== "boolean") {
      throw new RequestError("enabled must be true or false.");
    }

    const port = body.port === undefined ? before.port : body.port;
    if (
      typeof port !== "number" ||
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535
    ) {
      throw new RequestError("Choose a port between 1024 and 65535.");
    }

    saveRemoteSetting({ enabled: body.enabled, port });
    const after = await remoteInfo();

    const restartRequired =
      before.enabled !== after.enabled ||
      before.port !== after.port ||
      (after.enabled && !after.active) ||
      (!after.enabled && after.active);

    return Response.json({ ...after, restartRequired });
  } catch (error) {
    return jsonError(error);
  }
}
