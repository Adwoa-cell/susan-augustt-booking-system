import { createClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase.js';

const authClient = process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    })
  : null;

export async function requireUser(req, res, next) {
  if (!isSupabaseConfigured || !authClient) {
    return res.status(503).json({ error: 'Supabase is not configured. Set the server environment variables.' });
  }
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: 'Sign in is required.' });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Your session is invalid or expired.' });
  const { data: profile, error: profileError } = await supabase
    .from('profiles').select('id, full_name, role').eq('id', data.user.id).single();
  if (profileError) {
    console.error('Profile lookup failed:', {
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint
    });
    const missingProfile = profileError.code === 'PGRST116';
    return res.status(missingProfile ? 403 : 500).json({
      error: missingProfile
        ? 'No profile exists for this authenticated account. Apply the profile backfill migration.'
        : 'The server could not read your profile. Check the Supabase project and database grants.'
    });
  }
  req.user = { id: data.user.id, email: data.user.email, ...profile };
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Administrator access is required.' });
  next();
}
