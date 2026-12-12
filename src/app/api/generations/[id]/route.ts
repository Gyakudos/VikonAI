import { jsonError } from "@/lib/api";
import { deleteGeneration, getGeneration } from "@/lib/providers";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: RouteParams) {
  try {
    const { id } = await ctx.params;
    const generation = await getGeneration(id);
    return Response.json(generation);
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, ctx: RouteParams) {
  try {
    const { id } = await ctx.params;
    await deleteGeneration(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error);
  }
}
