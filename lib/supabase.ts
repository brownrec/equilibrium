import { createClient } from '@supabase/supabase-js'

// Supabase configuration
// Support both old (NEXT_PUBLIC_SUPABASE_ANON_KEY) and new (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY) key names
// In production, these MUST be set via environment variables
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = 
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY

// Validate configuration
if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing Supabase environment variables. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY")
}

// Validate URL format
if (!supabaseUrl.startsWith('https://') || !supabaseUrl.includes('.supabase.co')) {
  console.warn('⚠️ Supabase URL format looks incorrect. Expected format: https://xxxxx.supabase.co')
}

// Validate key format (JWT tokens start with 'eyJ', but newer publishable keys start with 'sb_publishable_')
if (!supabaseKey.startsWith('eyJ') && !supabaseKey.startsWith('sb_publishable_')) {
  console.warn('⚠️ Supabase API key format looks incorrect. Expected a JWT token starting with "eyJ" or "sb_publishable_"')
}

// Create and export Supabase client
export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})