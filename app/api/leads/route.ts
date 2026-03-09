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

type LeadEventType = 'lead_created' | 'status_change' | 'note_updated'

type LeadEventInsert = {
  lead_id: string
  clinic_id: string
  actor_id: string
  actor_role: StaffProfile['role']
  event_type: LeadEventType
  old_value: Record<string, unknown> | null
  new_value: Record<string, unknown> | null
}

function normalizeLeadRecord(row: Record<string, unknown>) {
  const painLevel = row.painLevel ?? row.painlevel ?? row['Pain level']
  return {
    ...row,
    painLevel,
  }
}

const WEB_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const WEB_RATE_LIMIT_MAX_REQUESTS = 12
const webSubmissionHits = new Map<string, { count: number; windowStart: number }>()

function getAccessToken(request: NextRequest) {
  const header = request.headers.get('authorization')
  if (!header || !header.startsWith('Bearer ')) return null
  return header.slice('Bearer '.length).trim()
}

function getClientIp(request: NextRequest) {
  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim()
    if (first) return first
  }

  const realIp = request.headers.get('x-real-ip')
  if (realIp) return realIp

  return 'unknown'
}

function isRateLimitedForWebSubmission(request: NextRequest) {
  const now = Date.now()
  const ip = getClientIp(request)
  const current = webSubmissionHits.get(ip)

  if (!current || now - current.windowStart > WEB_RATE_LIMIT_WINDOW_MS) {
    webSubmissionHits.set(ip, { count: 1, windowStart: now })
    return false
  }

  if (current.count >= WEB_RATE_LIMIT_MAX_REQUESTS) {
    return true
  }

  current.count += 1
  webSubmissionHits.set(ip, current)
  return false
}

async function getAuthenticatedStaff(request: NextRequest): Promise<{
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
    .single()

  if (profileError || !profile) return null

  return {
    supabase: authClient,
    profile: profile as StaffProfile,
    userId: user.id,
  }
}

async function insertLeadEvents(
  supabase: ReturnType<typeof getSupabaseClientWithToken>,
  events: LeadEventInsert[]
) {
  if (events.length === 0) return
  await supabase.from('lead_events').insert(events)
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

    const { data: events, error: eventsError } = await staff.supabase
      .from('lead_events')
      .select('*')
      .eq('clinic_id', staff.profile.clinic_id)
      .order('created_at', { ascending: false })
      .limit(500)

    if (eventsError) {
      return NextResponse.json({ error: eventsError.message }, { status: 400 })
    }

    return NextResponse.json({
      data: (data ?? []).map((row) => normalizeLeadRecord(row as Record<string, unknown>)),
      events: events ?? [],
    })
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
    let receptionStaff: Awaited<ReturnType<typeof getAuthenticatedStaff>> | null = null

    if (isReceptionSubmission) {
      receptionStaff = await getAuthenticatedStaff(request)
      if (!receptionStaff) {
        return NextResponse.json({ error: 'Unauthorized reception submission.' }, { status: 401 })
      }
      if (!['owner', 'reception'].includes(receptionStaff.profile.role)) {
        return NextResponse.json({ error: 'Insufficient permissions.' }, { status: 403 })
      }
      clinicId = receptionStaff.profile.clinic_id
    } else {
      if (isRateLimitedForWebSubmission(request)) {
        return NextResponse.json(
          { error: 'Too many booking attempts. Please try again shortly.' },
          { status: 429 }
        )
      }

      // Single-clinic MVP default routing for public web bookings.
      const defaultClinicId = process.env.DEFAULT_CLINIC_ID ?? process.env.NEXT_PUBLIC_DEFAULT_CLINIC_ID
      const clinicIdCheck = z.string().uuid().safeParse(defaultClinicId)
      if (!clinicIdCheck.success) {
        return NextResponse.json(
          { error: 'Server is missing DEFAULT_CLINIC_ID configuration.' },
          { status: 500 }
        )
      }
      clinicId = clinicIdCheck.data
    }

    const rowWithExtendedFields = {
      full_name: input.full_name,
      phone: input.phone,
      email: input.email || '',
      service: input.service,
      preferred_date: input.preferred_date || null,
      painlevel: input.painLevel,
      priority: getPriority(input.painLevel),
      source: input.source ?? 'web',
      status: input.status ?? 'new',
      notes: input.notes || null,
      clinic_id: clinicId,
    }

    const { data: extendedData, error: extendedError } = await supabase
      .from('leads')
      .insert([rowWithExtendedFields])
      .select('*')
      .single()

    if (!extendedError) {
      if (receptionStaff) {
        await insertLeadEvents(receptionStaff.supabase, [
          {
            lead_id: extendedData.id,
            clinic_id: receptionStaff.profile.clinic_id,
            actor_id: receptionStaff.userId,
            actor_role: receptionStaff.profile.role,
            event_type: 'lead_created',
            old_value: null,
            new_value: { status: extendedData.status ?? 'new' },
          },
        ])
      }

      return NextResponse.json(
        { data: normalizeLeadRecord(extendedData as unknown as Record<string, unknown>) },
        { status: 201 }
      )
    }

    return NextResponse.json({ error: extendedError.message }, { status: 400 })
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

    if (staff.profile.role === 'dentist' && notes !== undefined) {
      return NextResponse.json(
        { error: 'Dentist role can only update lead status.' },
        { status: 403 }
      )
    }

    const { data: existingLead, error: existingLeadError } = await supabase
      .from('leads')
      .select('id, status, notes')
      .eq('id', id)
      .eq('clinic_id', staff.profile.clinic_id)
      .single()

    if (existingLeadError || !existingLead) {
      return NextResponse.json({ error: 'Lead not found.' }, { status: 404 })
    }

    const payload: Record<string, unknown> = { status }
    if (notes !== undefined && staff.profile.role !== 'dentist') {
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

    const events: LeadEventInsert[] = []
    if (existingLead.status !== data.status) {
      events.push({
        lead_id: data.id,
        clinic_id: staff.profile.clinic_id,
        actor_id: staff.userId,
        actor_role: staff.profile.role,
        event_type: 'status_change',
        old_value: { status: existingLead.status ?? 'new' },
        new_value: { status: data.status ?? 'new' },
      })
    }
    if (notes !== undefined && staff.profile.role !== 'dentist') {
      const previousNotes = existingLead.notes ?? null
      const nextNotes = data.notes ?? null
      if (previousNotes !== nextNotes) {
        events.push({
          lead_id: data.id,
          clinic_id: staff.profile.clinic_id,
          actor_id: staff.userId,
          actor_role: staff.profile.role,
          event_type: 'note_updated',
          old_value: { notes: previousNotes },
          new_value: { notes: nextNotes },
        })
      }
    }
    await insertLeadEvents(supabase, events)

    return NextResponse.json({
      data: normalizeLeadRecord(data as unknown as Record<string, unknown>),
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update lead.' },
      { status: 500 }
    )
  }
}
