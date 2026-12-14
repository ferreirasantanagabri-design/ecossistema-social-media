import { getSupabaseBrowser } from '@/lib/supabase/browser';

export async function signIn(email: string, password: string) {
  const { data, error } = await getSupabaseBrowser().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}
export async function signOut() {
  const { error } = await getSupabaseBrowser().auth.signOut();
  if (error) throw error;
}
export async function currentUser() {
  const { data } = await getSupabaseBrowser().auth.getUser();
  return data.user;
}
