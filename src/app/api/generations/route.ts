import { jsonError, parseCreateInput } from "@/lib/api";
import { createGeneration, listGenerations } from "@/lib/providers";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Number(searchParams.get("limit") ?? "24");
    const offset = Number(searchParams.get("offset") ?? "0");

    const data = await listGenerations(limit, offset);
    return Response.json(data);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as unknown;
    const input = parseCreateInput(payload);
    const generation = await createGeneration(input);
    return Response.json(generation, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
