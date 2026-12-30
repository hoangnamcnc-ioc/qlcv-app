import { createClient } from '@supabase/supabase-js'
import { withToken, pickBase } from './session'
const supabaseUrl = pickBase(import.meta.env.VITE_SUPABASE_URL)
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY
const writePin = import.meta.env.VITE_WRITE_PIN
export const supabase = createClient(supabaseUrl, supabaseKey, {
  global: {
    fetch: withToken(supabaseUrl),
    headers: writePin ? { 'x-write-pin': writePin } : {}
  }
})
