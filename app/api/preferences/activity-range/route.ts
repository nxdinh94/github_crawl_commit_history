import { jsonError, parseActivityRange, readActivityRange, saveActivityRange } from "@/lib/server";

export async function GET() {
  return Response.json({ range: await readActivityRange() });
}

export async function PUT(request: Request) {
  try {
    const range = parseActivityRange(await request.json().catch(() => null));
    if (!range) return Response.json({ error: "Choose a valid date range." }, { status: 400 });
    await saveActivityRange(range);
    return Response.json({ range });
  } catch (error) { return jsonError(error, 500, "PUT /api/preferences/activity-range failed"); }
}
