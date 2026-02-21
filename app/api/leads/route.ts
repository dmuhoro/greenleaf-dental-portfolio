import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getSupabaseClient, getSupabaseClientWithToken } from '@/app/lib/supabase'

const statusValues = ['new', 'contacted', 'scheduled', 'arrived', 'no_show', 'cancelled', 'completed'] as const
const sourceValues = ['web', 'reception'] as const

const createLeadSchema = z.object({
  full_name: z.string().trim().min(2),
  phone: z.string().trim().min(7),
  email: z.string().trim().email().optional().or(z.literal('')),
  service: z.string().trim().min(2),
  preferred_date: z.string().optional().or(z.literal('')),
  painLevel: z.number().int().min(1).max(10),
  status: z.enum(statusValues).optional(),
  source: z.enum(sourceValues).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
})

const updateLeadSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(statusValues),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
})

function getPriority(painLevel: number) {
  if (painLevel >= 8) return 'RED'
  if (painLevel >= 5) return 'YELLOW'
  return 'GREEN'
}

type StaffProfile = {
  clinic_id: string
  role: 'owner' | 'dentist' | 'reception'
}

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

    const { data, error } = await staff.supabase
      .from('leads')
      .select('*')
      .eq('clinic_id', staff.profile.clinic_id)
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load leads.' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = createLeadSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const input = parsed.data
    const supabase = getSupabaseClient()

    const isReceptionSubmission = (input.source ?? 'web') === 'reception'
    let clinicId: string | null = null

    if (isReceptionSubmission) {
      const staff = await getAuthenticatedStaff(request)
      if (!staff) {
        return NextResponse.json({ error: 'Unauthorized reception submission.' }, { status: 401 })
      }
      if (!['owner', 'dentist', 'reception'].includes(staff.profile.role)) {
        return NextResponse.json({ error: 'Insufficient permissions.' }, { status: 403 })
      }
      clinicId = staff.profile.clinic_id
    }

    const rowWithExtendedFields = {
      full_name: input.full_name,
      phone: input.phone,
      email: input.email || '',
      service: input.service,
      preferred_date: input.preferred_date || null,
      painLevel: input.painLevel,
      priority: getPriority(input.painLevel),
      source: input.source ?? 'web',
      status: input.status ?? 'new',
      notes: input.notes || null,
      clinic_id: clinicId,
    }

    let insertError: string | null = null

    const { data: extendedData, error: extendedError } = await supabase
      .from('leads')
      .insert([rowWithExtendedFields])
      .select('*')
      .single()

    if (!extendedError) {
      return NextResponse.json({ data: extendedData }, { status: 201 })
    }

    insertError = extendedError.message

    if (isReceptionSubmission) {
      return NextResponse.json(
        { error: extendedError.message },
        { status: 400 }
      )
    }

    const { data: fallbackData, error: fallbackError } = await supabase
      .from('leads')
      .insert([
        {
          full_name: input.full_name,
          phone: input.phone,
          email: input.email || '',
          service: input.service,
          preferred_date: input.preferred_date || null,
          painLevel: input.painLevel,
          priority: getPriority(input.painLevel),
        },
      ])
      .select('*')
      .single()

    if (fallbackError) {
      return NextResponse.json(
        { error: fallbackError.message, details: insertError },
        { status: 400 }
      )
    }

    return NextResponse.json({ data: fallbackData, warning: insertError }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create lead.' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const parsed = updateLeadSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const { id, status, notes } = parsed.data
    const supabase = staff.supabase

    const payload: Record<string, unknown> = { status }
    if (notes !== undefined) {
      payload.notes = notes || null
    }

    const { data, error } = await supabase
      .from('leads')
      .update(payload)
      .eq('id', id)
      .eq('clinic_id', staff.profile.clinic_id)
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update lead.' },
      { status: 500 }
    )
  }
}
