import { getPublicMembers } from "@/lib/supabase/public-members";
import { Member, SanityImage } from "@/sanity/types";
import { urlFor } from "@/sanity/lib/image";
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

// Sanity throws on a link that isn't one of its photos. Show the empty frame for that
// member instead: the sign-in page draws the directory too, so both would go down.
function profileImage(url: string | null): SanityImage | undefined {
  if (!url) return undefined;
  const image: SanityImage = { _type: "image", asset: { url } };
  try {
    urlFor(image).url();
    return image;
  } catch {
    return undefined;
  }
}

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
    profileImage: profileImage(m.profile_image_url),
    school: m.school as Member["school"],
    program: m.program || undefined,
    graduatingClass: m.graduating_class || undefined,
    specialties: m.specialties,
    workSchedule: m.work_schedule,
  }));

  return <DirectoryClient members={members} initialQuery={query.toString()} />;
}
