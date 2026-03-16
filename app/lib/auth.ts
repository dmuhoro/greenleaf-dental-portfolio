/**
 * Shared auth helpers for clinic-scoped API routes.
 * Multi-tenant: every request is scoped to staff's clinic_id.
 */
import { NextRequest } from 'next/server'

import { getSupabaseClientWithToken } from '@/app/lib/supabase'

export type StaffRole = 'owner' | 'dentist' | 'assistant' | 'receptionist' | 'reception'

export type StaffProfile = {
  clinic_id: string
  role: StaffRole
  user_id: string
}

export function getAccessToken(request: NextRequest): string | null {
  const header = request.headers.get('authorization')
  if (!header || !header.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim()
}

export async function getAuthenticatedStaff(request: NextRequest): Promise<{
  supabase: ReturnType<typeof getSupabaseClientWithToken>
  profile: StaffProfile
  userId: string
} | null> {
  const accessToken = getAccessToken(request)
  if (!accessToken) return null

  const authClient = getSupabaseClientWithToken(accessToken)
  const {
    data: { user },
    error: userError,
  } = await authClient.auth.getUser()

  if (userError || !user) return null

  const { data: profile, error: profileError } = await authClient
    .from('staff_profiles')
    .select('clinic_id, role')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()

  if (profileError || !profile) return null

  return {
    supabase: authClient,
    profile: { ...profile, user_id: user.id } as StaffProfile,
    userId: user.id,
  }
}

export function requireRole(staff: { profile: StaffProfile }, allowed: StaffRole[]): boolean {
  const role = staff.profile.role
  if (role === 'reception') return allowed.includes('receptionist')
  return allowed.includes(role)
}
