import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

import { mediaFilePath, mediaStat } from "@/lib/media";

type RouteParams = { params: Promise<{ id: string }> };

function streamBody(file: string, start?: number, end?: number) {
  return Readable.toWeb(
    createReadStream(file, start !== undefined ? { start, end } : undefined),
  ) as unknown as ReadableStream;
}

export async function GET(request: Request, ctx: RouteParams) {
  const { id } = await ctx.params;
  const stat = mediaStat(id);
  if (!stat) {
    return Response.json({ error: "Video not found." }, { status: 404 });
  }

  const file = mediaFilePath(id);
  const range = request.headers.get("range");

  // Range support lets the <video> element seek without downloading the clip
  // again, which matters for 1080p renders.
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        return new Response(streamBody(file, start, end), {
          status: 206,
          headers: {
            "content-type": "video/mp4",
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${stat.size}`,
            "accept-ranges": "bytes",
            "cache-control": "private, max-age=3600",
          },
        });
      }
    }
  }

  return new Response(streamBody(file), {
    headers: {
      "content-type": "video/mp4",
      "content-length": String(stat.size),
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=3600",
    },
  });
}
