import { getPublicMembers } from "@/lib/supabase/public-members";
import { Member } from "@/sanity/types";
import DirectoryClient from "./DirectoryClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Directory | Design Waterloo",
  openGraph: {
    title: "Directory | Design Waterloo",
    images: [{ url: "/ogimage.png", width: 1200, height: 630 }],
  },
  twitter: {
    title: "Directory | Design Waterloo",
    images: ["/ogimage.png"],
  },
};

export default async function DirectoryPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  // Reading the search above makes this page render per visit; the list is shared.
  const supabaseMembers = await getPublicMembers().catch((error) => {
    console.error("[directory]", error);
    return [];
  });

  // Transform Supabase data to match existing Member interface
  const members: Member[] = supabaseMembers.map((m) => ({
    _id: m.id,
    _type: "member",
    _createdAt: m.created_at,
    memberId: m.member_id,
    firstName: m.first_name,
    lastName: m.last_name,
    slug: { current: m.slug },
    profileImage: m.profile_image_url
      ? {
          _type: "image",
          asset: {
            url: m.profile_image_url,
          },
        }
      : undefined,
    school: m.school as Member["school"],
    program: m.program || undefined,
    graduatingClass: m.graduating_class || undefined,
    specialties: m.specialties,
    workSchedule: m.work_schedule,
  }));

  return <DirectoryClient members={members} initialQuery={query.toString()} />;
}
