import { createClient } from '@/lib/supabase/server';
import { notFound } from 'next/navigation';
import { canAccessGroup, canAccessTier, AccessGroup, MemberTier } from '@/types';
import CourseView from './CourseView';

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user!.id).single();

  const { data: course } = await supabase
    .from('courses')
    .select('*, lessons:course_lessons(*)')
    .eq('slug', slug)
    .eq('is_published', true)
    .single();

  if (!course) notFound();

  const userTier: MemberTier = (profile?.tier as MemberTier) || 'free';
  const courseAccessGroup = (course as { access_group?: AccessGroup }).access_group;
  const accessible = courseAccessGroup
    ? canAccessGroup(userTier, courseAccessGroup)
    : canAccessTier(userTier, (course.tier_required as MemberTier) || 'free');

  const { data: progress } = await supabase
    .from('course_progress')
    .select('lesson_id')
    .eq('user_id', user!.id);

  const completedLessonIds = (progress || []).map(p => p.lesson_id);

  // Don't serialize lesson/intro video URLs to clients who failed the gate —
  // the RSC payload is visible in the document even when CourseView only
  // renders the upgrade prompt. RLS still lets any member read these rows
  // directly; that's a follow-up SQL change (see security report).
  const clientCourse = accessible
    ? course
    : {
        ...course,
        intro_video_url: null,
        lessons: (course.lessons || []).map((l: { video_url?: string }) => ({
          ...l,
          video_url: undefined,
        })),
      };

  return (
    <CourseView
      course={clientCourse}
      profile={profile}
      completedLessonIds={completedLessonIds}
      accessible={accessible}
    />
  );
}
