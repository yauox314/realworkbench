import { NextRequest } from "next/server";
import { getLiveChainProfile } from "@/lib/agent/chainProfile";
import { getSkillCatalog } from "@/lib/agent/skillEngine";

export async function GET(req: NextRequest) {
  try {
    const forceRefresh = req.nextUrl.searchParams.get("refresh") === "1";
    const chainProfile = await getLiveChainProfile(forceRefresh);
    const snapshot = await getSkillCatalog({ forceRefresh, chainProfile });

    return new Response(
      JSON.stringify({
        chainProfile,
        remoteRegistryEnabled: snapshot.remoteRegistryEnabled,
        remoteFetchedAt: snapshot.remoteFetchedAt,
        totalSkills: snapshot.skills.length,
        skills: snapshot.skills.map((s) => ({
          id: s.id,
          title: s.title,
          version: s.version,
          layer: s.layer,
          priority: s.priority,
          chains: s.chains,
          axis: s.axis,
          tags: s.tags,
          requires: s.requires,
          excludes: s.excludes,
          summary: s.summary,
          triggers: s.triggers,
          source: s.source,
        })),
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to inspect skills";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
