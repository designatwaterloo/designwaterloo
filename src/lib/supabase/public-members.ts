import { cache } from "react";
import { cookies } from "next/headers";
import { revalidateTag, unstable_cache } from "next/cache";
import type { Member, MemberExperience, MemberLeadership } from "@/types/database";
import { createStaticClient } from "./static";
import { TEST_ACCOUNT_EMAIL_SUFFIX } from "./test-accounts";

// What a signed-out visitor may read, shared between visitors for 30 seconds.
// Everything here uses the anonymous client, so the database's own rules decide
// what's public. Never read through a signed-in client in this file: its answer
// would be handed to the next visitor.
const TAG = "public-members";
const SHARE_SECONDS = 30;

/** Call after any change to a member, so the next visitor sees it straight away. */
export function refreshPublicMembers() {
  revalidateTag(TAG);
}

export interface MemberWithRelations extends Member {
  member_experiences: MemberExperience[];
  member_leadership: MemberLeadership[];
}

export type PublicMember = Pick<Member,
  | "id" | "created_at" | "member_id" | "first_name" | "last_name" | "slug" | "profile_image_url"
  | "school" | "program" | "graduating_class" | "specialties" | "work_schedule">;

// Failures throw, so an outage is never remembered as an empty directory.
export const getPublicMembers = cache(unstable_cache(
  async (): Promise<PublicMember[]> => {
    const { data, error } = await createStaticClient()
      .from("members")
      .select("id, created_at, member_id, first_name, last_name, slug, profile_image_url, school, program, graduating_class, specialties, work_schedule")
      .eq("onboarding_completed", true)
      .eq("is_approved", true)
      .not("school_email", "ilike", `%${TEST_ACCOUNT_EMAIL_SUFFIX}`)
      .order("member_id", { ascending: true });
    if (error) throw new Error(`Could not load the directory: ${error.message}`);
    return data as PublicMember[];
  },
  ["public-members"],
  { revalidate: SHARE_SECONDS, tags: [TAG] },
));

const readPublicProfile = unstable_cache(
  async (slug: string): Promise<MemberWithRelations | null> => {
    const { data, error } = await createStaticClient()
      .from("members")
      .select("*, member_experiences (*), member_leadership (*)")
      .eq("slug", slug).eq("is_approved", true)
      .maybeSingle<MemberWithRelations>();
    if (error) throw new Error(`Could not load this profile: ${error.message}`);
    return data;
  },
  ["public-profile"],
  { revalidate: SHARE_SECONDS, tags: [TAG] },
);

/** True if this visitor has a session, valid or not. The same test as src/middleware.ts. */
export async function hasSessionCookie() {
  return (await cookies()).getAll().some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
}

/**
 * True if a signed-out visitor is asking for someone in the directory.
 * Anything else (a member, an old username, a made-up one) is looked up live.
 * Keeping to the directory also stops made-up addresses from filling the cache.
 */
export const isSharedProfile = cache(async (slug: string) => {
  if (await hasSessionCookie()) return false;
  try {
    return (await getPublicMembers()).some((member) => member.slug === slug);
  } catch {
    return false;
  }
});

/** The shared copy of a directory member's profile, or null to look it up live. */
export const getSharedProfile = cache(async (slug: string) =>
  (await isSharedProfile(slug)) ? readPublicProfile(slug) : null);
