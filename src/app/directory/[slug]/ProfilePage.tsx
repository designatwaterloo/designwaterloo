import { cache } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import Footer from "@/components/Footer";
import Link from "@/components/Link";
import styles from "./page.module.css";
import { createClient } from "@/lib/supabase/server";
import { createStaticClient } from "@/lib/supabase/static";
import { getSharedProfile, hasSessionCookie, PUBLIC_COLUMNS, type MemberWithRelations } from "@/lib/supabase/public-members";
import { notFound } from "next/navigation";
import { getNextAvailableTerm, getTermsWithStatus } from "@/lib/termUtils";
import type { Metadata } from "next";
import ProfileContent from "./ProfileContent";
import AdminReviewBar from "@/components/AdminReviewBar";
import type { EditableFields, ExperienceEntry, LeadershipEntry } from "@/components/InlineEdit";
import { PROGRAMS } from "@/data/programs";


const getUser = cache(async () =>
  (await hasSessionCookie()) ? (await (await createClient()).auth.getUser()).data.user : null);

// Members see their own profile live, and reviewers the ones waiting for them:
// that read is never shared. Everyone else's comes from the public copy.
const getProfile = cache(async (slug: string) => {
  if (await getUser()) {
    const { data, error } = await (await createClient()).from("members")
      .select("*, member_experiences (*), member_leadership (*)")
      .eq("slug", slug).maybeSingle<MemberWithRelations>();
    if (error) throw error;
    if (data) return data;
  }
  const shared = await getSharedProfile(slug);
  if (shared) return shared;
  // Published moments ago outside the app, or the shared read failed.
  const { data, error } = await createStaticClient().from("members")
    .select(PUBLIC_COLUMNS).eq("slug", slug).maybeSingle<MemberWithRelations>();
  if (error) throw error;
  return data;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const member = await getProfile(slug);

  if (!member) {
    return { title: "Member Not Found | Design Waterloo" };
  }

  const title = `${member.first_name} ${member.last_name} | Design Waterloo`;
  const ogImage = member.profile_image_url || "/ogimage.png";

  return {
    title,
    alternates: { canonical: `https://designwaterloo.com/@${member.slug}` },
    openGraph: {
      url: `https://designwaterloo.com/@${member.slug}`,
      title,
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    twitter: {
      title,
      images: [ogImage],
    },
  };
}

export default async function PersonDetail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const member = await getProfile(slug);
  if (!member) {
    notFound();
  }

  const user = await getUser();
  const isOwner = Boolean(user && member.auth_user_id === user.id);

  // Only allow the member themselves or an admin to view unapproved / non-approved profiles
  let isAdminPreview = false;
  if (!member.is_approved) {
    let isAdmin = false;
    if (user && !isOwner) {
      const { data: viewer } = (await (await createClient())
        .from("members")
        .select("is_admin")
        .eq("auth_user_id", user.id)
        .maybeSingle()) as { data: { is_admin: boolean } | null };
      isAdmin = !!viewer?.is_admin || (user.app_metadata?.design_waterloo_role === "admin" && member.review_status === "pending_review");
    }
    if (!isOwner && !isAdmin) {
      notFound();
    }
    // Admin preview only for pending_review profiles
    isAdminPreview = isAdmin && member.review_status === "pending_review";
  }

  const nextAvailableTerm = getNextAvailableTerm(member.work_schedule);
  const allTerms = getTermsWithStatus(member.work_schedule);

  const programSuggestions = PROGRAMS[member.school ?? ""] ?? [];

  // Map to inline-edit shapes
  const initialFields: EditableFields = {
    program: member.program,
    graduating_class: member.graduating_class,
    bio: member.bio,
    public_email: member.public_email,
    specialties: member.specialties ?? [],
    work_schedule: member.work_schedule ?? [],
    profile_image_url: member.profile_image_url,
    linkedin: member.linkedin,
    portfolio: member.portfolio,
    instagram: member.instagram,
    twitter: member.twitter,
    github: member.github,
    behance: member.behance,
    dribbble: member.dribbble,
  };

  const initialExperiences: ExperienceEntry[] = member.member_experiences.map((exp) => ({
    id: exp.id,
    end_month: exp.end_month,
    end_year: exp.end_year,
    description: exp.description,
    location: exp.location,
    employment_type: exp.employment_type,

    positionTitle: exp.position_title,
    company: exp.company,
    startMonth: exp.start_month,
    startYear: exp.start_year,
    isCurrent: exp.is_current,
    link: exp.link,
  }));

  const initialLeadership: LeadershipEntry[] = member.member_leadership.map((lead) => ({
    id: lead.id,
    positionTitle: lead.position_title,
    org: lead.organization,
    startMonth: lead.start_month,
    startYear: lead.start_year,
    isCurrent: lead.is_current,
    link: lead.link,
  }));

  return (
    <div>
      <main className="w-full">
        {(member.is_approved || isOwner) && (
          <div className={styles.pageBar}>
            {member.is_approved && (
              <Link href={isAdminPreview ? "/admin" : "/directory"} className={styles.backButton} aria-label={isAdminPreview ? "Back to admin" : "Back to directory"}>
                <ArrowLeftIcon aria-hidden="true" />
                <span>{isAdminPreview ? "Admin" : "Directory"}</span>
              </Link>
            )}
            {isOwner && (
              <Link href="/dashboard" className={styles.editButton}>
                Edit Profile
              </Link>
            )}
          </div>
        )}
        <ProfileContent
          memberId={member.id}
          memberSlug={member.slug}
          firstName={member.first_name}
          lastName={member.last_name}
          school={member.school}
          publicEmail={member.public_email}
          isApproved={member.is_approved}
          reviewStatus={member.review_status}
          rejectionFeedback={member.rejection_feedback}
          nextAvailableTerm={nextAvailableTerm}
          allTerms={allTerms}
          initialFields={initialFields}
          initialExperiences={initialExperiences}
          initialLeadership={initialLeadership}
          programSuggestions={programSuggestions}
        />
      </main>

      <Footer />

      {isAdminPreview && (
        <AdminReviewBar
          memberId={member.id}
          memberName={`${member.first_name} ${member.last_name}`}
        />
      )}
    </div>
  );
}
