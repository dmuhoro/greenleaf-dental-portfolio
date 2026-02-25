import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getSupabaseClientWithToken } from '@/app/lib/supabase'

type StaffProfile = {
  clinic_id: string
  role: 'owner' | 'dentist' | 'reception'
}

type LeadStatus = 'new' | 'contacted' | 'scheduled' | 'arrived' | 'no_show' | 'cancelled' | 'completed'

type Lead = {
  id: string
  full_name: string
  phone: string
  email: string | null
  service: string
  preferred_date: string | null
  painLevel: number
  priority: 'RED' | 'YELLOW' | 'GREEN'
  status?: LeadStatus
  source?: 'web' | 'reception'
  notes?: string | null
  created_at: string
}

const querySchema = z.object({
  range: z.enum(['7d', '30d']).default('7d'),
})

function getAccessToken(request: NextRequest) {
  const header = request.headers.get('authorization')
  if (!header || !header.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim()
}

async function getAuthenticatedStaff(request: NextRequest): Promise<{
  supabase: ReturnType<typeof getSupabaseClientWithToken>
  profile: StaffProfile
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
    .single()

  if (profileError || !profile) return null

  return {
    supabase: authClient,
    profile: profile as StaffProfile,
  }
}

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (staff.profile.role !== 'owner') {
      return NextResponse.json({ error: 'Forbidden: owner role required.' }, { status: 403 })
    }

    const parsed = querySchema.safeParse({
      range: request.nextUrl.searchParams.get('range') || undefined,
    })

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const range = parsed.data.range
    const days = range === '7d' ? 7 : 30
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

    const { data, error } = await staff.supabase
      .from('leads')
      .select('*')
      .eq('clinic_id', staff.profile.clinic_id)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1000)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const rows = (data ?? []) as Lead[]

    const byStatus: Record<LeadStatus, number> = {
      new: 0,
      contacted: 0,
      scheduled: 0,
      arrived: 0,
      no_show: 0,
      cancelled: 0,
      completed: 0,
    }

    for (const lead of rows) {
      byStatus[lead.status ?? 'new'] += 1
    }

    const resolved = byStatus.completed + byStatus.no_show + byStatus.arrived
    const noShowRate = resolved === 0 ? 0 : (byStatus.no_show / resolved) * 100
    const completionRate = resolved === 0 ? 0 : (byStatus.completed / resolved) * 100

    return NextResponse.json({
      range,
      rows,
      metrics: {
        byStatus,
        noShowRate,
        completionRate,
        total: rows.length,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load reports.' },
      { status: 500 }
    )
  }
}
