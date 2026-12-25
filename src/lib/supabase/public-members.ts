import { cache } from "react";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Member, MemberExperience, MemberLeadership } from "@/types/database";
import { createStaticClient } from "./static";
import { TEST_ACCOUNT_EMAIL_SUFFIX } from "./test-accounts";

// The public directory with everyone's profile, read once and shared between
// signed-out visitors. Everything here uses the anonymous client, so the
// database's own rules decide what's public. Never read through a signed-in
// client in this file: its answer would be handed to the next visitor.
//
// Changes made in the app clear the shared copy at once. These limits are for
// changes made elsewhere, such as in the Supabase dashboard.
const REFRESH_AFTER = 5 * 60_000; // answer from the copy, and read a new one behind it
const NEVER_OLDER = 15 * 60_000; // wait for a new one

export interface MemberWithRelations extends Member {
  member_experiences: MemberExperience[];
  member_leadership: MemberLeadership[];
}

// Only what public pages show. School emails and account ids stay out.
const COLUMNS = "id, created_at, member_id, first_name, last_name, slug, school, program, graduating_class, bio, " +
  "public_email, specialties, work_schedule, profile_image_url, linkedin, portfolio, instagram, twitter, github, " +
  "behance, dribbble, is_approved, review_status, member_experiences (*), member_leadership (*)";

interface Shared { members?: MemberWithRelations[]; readAt: number; version: number; reading?: Promise<MemberWithRelations[]> }
// Pages and API routes are bundled apart but run in one process, so the copy
// lives on globalThis. A second server would need a store both can reach.
const holder = globalThis as typeof globalThis & { __publicMembers?: Shared };
const shared = (holder.__publicMembers ??= { readAt: 0, version: 0 });

/** Call after any change to a member, so the next visitor sees it straight away. */
export function refreshPublicMembers() {
  shared.version++;
  shared.members = shared.reading = undefined;
  revalidatePath("/");
}

function read(): Promise<MemberWithRelations[]> {
  if (shared.reading) return shared.reading;
  const { version } = shared;
  const startedAt = Date.now();
  const reading = (async () => {
    const { data, error } = await createStaticClient()
      .from("members")
      .select(COLUMNS)
      .eq("onboarding_completed", true)
      .eq("is_approved", true)
      .not("school_email", "ilike", `%${TEST_ACCOUNT_EMAIL_SUFFIX}`)
      .order("member_id", { ascending: true });
    // Thrown, so an outage is never remembered as an empty directory.
    if (error) throw new Error(`Could not load the directory: ${error.message}`);
    const members = data as unknown as MemberWithRelations[];
    // If someone's profile changed meanwhile, this may be the old answer: don't keep it.
    if (shared.version === version) Object.assign(shared, { members, readAt: startedAt });
    return members;
  })();
  shared.reading = reading;
  const done = () => { if (shared.reading === reading) shared.reading = undefined; };
  reading.then(done, done);
  return reading;
}

export const getPublicMembers = cache(async (): Promise<MemberWithRelations[]> => {
  const { members, readAt } = shared;
  const age = Date.now() - readAt;
  if (!members || age >= NEVER_OLDER) return read();
  if (age >= REFRESH_AFTER) read().catch((error) => console.error("[directory]", error));
  return members;
});

/** True if this visitor has a session, valid or not. The same test as src/middleware.ts. */
export async function hasSessionCookie() {
  return (await cookies()).getAll().some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));
}

/**
 * The shared copy of a directory member's profile, for signed-out visitors.
 * Null means look it up live: for a signed-in member, an old username, or a made-up one.
 */
export const getSharedProfile = cache(async (slug: string): Promise<MemberWithRelations | null> => {
  if (await hasSessionCookie()) return null;
  const members = await getPublicMembers().catch(() => []);
  return members.find((member) => member.slug === slug) ?? null;
});
