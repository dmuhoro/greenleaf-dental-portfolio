import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getSupabaseClient, getSupabaseClientWithToken } from '@/app/lib/supabase'
import { getAuthenticatedStaff, requireRole, type StaffProfile } from '@/app/lib/auth'

const statusValues = ['new', 'contacted', 'scheduled', 'arrived', 'no_show', 'cancelled', 'completed'] as const
const sourceValues = ['web', 'reception'] as const

const emailField = z
  .string()
  .trim()
  .optional()
  .transform((value) => value ?? '')
  .refine(
    (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    'Invalid email address'
  )

const createLeadSchema = z.object({
  full_name: z.string().trim().min(2),
  phone: z.string().trim().min(7),
  email: emailField,
  service: z.string().trim().min(2),
  preferred_date: z.string().optional().or(z.literal('')).nullable(),
  painLevel: z.number().int().min(1).max(10),
  status: z.enum(statusValues).optional(),
  source: z.enum(sourceValues).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  clinic_id: z.string().uuid().nullable().optional().transform((value) => value ?? undefined),
  dentist_id: z.string().uuid().nullable().optional(),
  patient_id: z.string().uuid().nullable().optional(),
  slot_start: z.string().datetime().nullable().optional(),
  slot_end: z.string().datetime().nullable().optional(),
})

const updateLeadSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(statusValues),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  patient_id: z.string().uuid().nullable().optional(),
  dentist_id: z.string().uuid().nullable().optional(),
  slot_start: z.string().datetime().nullable().optional(),
  slot_end: z.string().datetime().nullable().optional(),
})

function getPriority(painLevel: number) {
  if (painLevel >= 8) return 'RED'
  if (painLevel >= 5) return 'YELLOW'
  return 'GREEN'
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

type ReminderJobInsert = {
  clinic_id: string
  lead_id: string
  channel: 'sms' | 'whatsapp'
  template: string
  payload: Record<string, unknown>
  scheduled_for: string
  status: 'pending'
  created_by: string
}

function normalizeLeadRecord(row: Record<string, unknown>) {
  const painLevel = row.painLevel ?? row.painlevel ?? row['Pain level']
  return {
    ...row,
    painLevel,
  }
}

function computeReminderSchedule(slotStartIso: string): { template: string; scheduled_for: string }[] {
  const start = new Date(slotStartIso).getTime()
  if (Number.isNaN(start)) return []

  const candidates = [
    { template: 'appointment_reminder_24h', offsetMs: 24 * 60 * 60 * 1000 },
    { template: 'appointment_reminder_2h', offsetMs: 2 * 60 * 60 * 1000 },
  ]

  const now = Date.now()
  return candidates
    .map((c) => ({ template: c.template, scheduled_for: new Date(start - c.offsetMs).toISOString() }))
    .filter((r) => new Date(r.scheduled_for).getTime() > now)
}

async function tryCreateReminderJobs(args: {
  supabase: ReturnType<typeof getSupabaseClientWithToken>
  clinicId: string
  leadId: string
  createdBy: string
  slotStartIso: string | null
}) {
  if (!args.slotStartIso) return

  const schedule = computeReminderSchedule(args.slotStartIso)
  if (schedule.length === 0) return

  const jobs: ReminderJobInsert[] = schedule.map((s) => ({
    clinic_id: args.clinicId,
    lead_id: args.leadId,
    channel: 'sms',
    template: s.template,
    payload: { lead_id: args.leadId },
    scheduled_for: s.scheduled_for,
    status: 'pending',
    created_by: args.createdBy,
  }))

  // Best-effort: reminder_jobs may not be migrated in some environments yet.
  try {
    await args.supabase.from('reminder_jobs').insert(jobs)
  } catch {
    // no-op
  }
}

const WEB_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const WEB_RATE_LIMIT_MAX_REQUESTS = 12
const webSubmissionHits = new Map<string, { count: number; windowStart: number }>()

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

    const clinicId = request.nextUrl.searchParams.get('clinic_id') || staff.profile.clinic_id
    const dentistId = request.nextUrl.searchParams.get('dentist_id')
    const limit = Math.min(
      parseInt(request.nextUrl.searchParams.get('limit') ?? '100', 10) || 100,
      200
    )

    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    let query = staff.supabase
      .from('leads')
      .select('*')
      .eq('clinic_id', clinicId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (dentistId) {
      query = query.eq('dentist_id', dentistId)
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const normalized = (data ?? []).map((row) => normalizeLeadRecord(row as Record<string, unknown>))
    if (normalized.length > 0) {
      const leadIds = normalized.map((row) => row.id).filter(Boolean)
      const { data: payments } = await staff.supabase
        .from('payments')
        .select('lead_id, amount')
        .eq('clinic_id', staff.profile.clinic_id)
        .in('lead_id', leadIds)

      const totals = new Map<string, number>()
      for (const payment of payments ?? []) {
        const leadId = (payment as { lead_id: string | null }).lead_id
        if (!leadId) continue
        const amount = Number((payment as { amount: number | string }).amount) || 0
        totals.set(leadId, (totals.get(leadId) ?? 0) + amount)
      }

      for (const row of normalized) {
        const id = row.id as string
        row.paid_total = totals.get(id) ?? 0
      }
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
      data: normalized,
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
    const isReceptionSubmission = (input.source ?? 'web') === 'reception'
    let clinicId: string | null = null
    let receptionStaff: Awaited<ReturnType<typeof getAuthenticatedStaff>> | null = null

    if (isReceptionSubmission) {
      receptionStaff = await getAuthenticatedStaff(request)
      if (!receptionStaff) {
        return NextResponse.json({ error: 'Unauthorized reception submission.' }, { status: 401 })
      }
      if (!requireRole(receptionStaff, ['owner', 'receptionist'])) {
        return NextResponse.json({ error: 'Insufficient permissions.' }, { status: 403 })
      }
      clinicId = receptionStaff.profile.clinic_id
    } else {
      const supabase = getSupabaseClient()

      if (isRateLimitedForWebSubmission(request)) {
        return NextResponse.json(
          { error: 'Too many booking attempts. Please try again shortly.' },
          { status: 429 }
        )
      }

      // Web: use clinic_id from request or fall back to DEFAULT_CLINIC_ID.
      if (input.clinic_id) {
        const { data: clinic } = await supabase
          .from('clinics')
          .select('id')
          .eq('id', input.clinic_id)
          .single()
        if (!clinic) {
          return NextResponse.json({ error: 'Invalid clinic ID.' }, { status: 400 })
        }
        clinicId = input.clinic_id
      } else {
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
    }

    if (!clinicId) {
      return NextResponse.json({ error: 'Failed to resolve clinic_id.' }, { status: 500 })
    }

    const supabase = isReceptionSubmission && receptionStaff ? receptionStaff.supabase : getSupabaseClient()

    if (!isReceptionSubmission) {
      if (input.patient_id) {
        return NextResponse.json({ error: 'patient_id is not allowed for web submissions.' }, { status: 400 })
      }
      if (input.slot_start || input.slot_end) {
        return NextResponse.json({ error: 'slot_start/slot_end are not allowed for web submissions.' }, { status: 400 })
      }
      if (input.dentist_id) {
        return NextResponse.json({ error: 'dentist_id is not allowed for web submissions.' }, { status: 400 })
      }
    }

    if (isReceptionSubmission && input.status === 'scheduled') {
      if (!input.slot_start || !input.slot_end) {
        return NextResponse.json(
          { error: 'slot_start and slot_end are required when status is scheduled.' },
          { status: 400 }
        )
      }
    }

    // Validate patient_id if provided (reception only): must belong to this clinic.
    let patientId: string | null = null
    if (isReceptionSubmission && input.patient_id) {
      const { data: patient } = await supabase
        .from('patients')
        .select('id')
        .eq('id', input.patient_id)
        .eq('clinic_id', clinicId)
        .single()
      if (!patient) {
        return NextResponse.json(
          { error: 'Invalid patient ID or patient not found at this clinic.' },
          { status: 400 }
        )
      }
      patientId = input.patient_id
    }

    // Validate dentist_id if provided: must be a dentist at this clinic.
    let dentistId: string | null = null
    if (isReceptionSubmission && input.dentist_id) {
      const { data: dentist } = await supabase
        .from('staff_profiles')
        .select('user_id')
        .eq('user_id', input.dentist_id)
        .eq('clinic_id', clinicId)
        .eq('role', 'dentist')
        .single()
      if (!dentist) {
        return NextResponse.json(
          { error: 'Invalid dentist ID or dentist not found at this clinic.' },
          { status: 400 }
        )
      }
      dentistId = input.dentist_id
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
      dentist_id: dentistId,
      patient_id: patientId,
      slot_start: input.slot_start ?? null,
      slot_end: input.slot_end ?? null,
    }

    if (isReceptionSubmission && rowWithExtendedFields.status === 'scheduled' && dentistId && rowWithExtendedFields.slot_start) {
      const { data: conflict } = await supabase
        .from('leads')
        .select('id')
        .eq('dentist_id', dentistId)
        .eq('slot_start', rowWithExtendedFields.slot_start)
        .not('status', 'in', '(cancelled,no_show)')
        .maybeSingle()
      if (conflict) {
        return NextResponse.json(
          { error: 'This slot is already booked. Choose another.' },
          { status: 409 }
        )
      }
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

        if (extendedData.status === 'scheduled') {
          const slotStartIso =
            (extendedData as unknown as { slot_start?: string | null }).slot_start ?? null
          await tryCreateReminderJobs({
            supabase: receptionStaff.supabase,
            clinicId: receptionStaff.profile.clinic_id,
            leadId: extendedData.id,
            createdBy: receptionStaff.userId,
            slotStartIso,
          })
        }
      }

      return NextResponse.json(
        { data: normalizeLeadRecord(extendedData as unknown as Record<string, unknown>) },
        { status: 201 }
      )
    }

    if (extendedError?.code === '23505') {
      return NextResponse.json(
        { error: 'This slot is already booked. Choose another.' },
        { status: 409 }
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

    const { id, status, notes, patient_id, dentist_id, slot_start, slot_end } = parsed.data
    const supabase = staff.supabase

    if (staff.profile.role === 'dentist' && notes !== undefined) {
      return NextResponse.json(
        { error: 'Dentist role can only update lead status.' },
        { status: 403 }
      )
    }

    const { data: existingLead, error: existingLeadError } = await supabase
      .from('leads')
      .select('id, status, notes, dentist_id')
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
    if (patient_id !== undefined) {
      if (patient_id) {
        const { data: patient } = await supabase
          .from('patients')
          .select('id')
          .eq('id', patient_id)
          .eq('clinic_id', staff.profile.clinic_id)
          .single()
        if (!patient) {
          return NextResponse.json({ error: 'Patient not found or belongs to another clinic.' }, { status: 404 })
        }
      }
      payload.patient_id = patient_id
    }
    if (dentist_id !== undefined) {
      if (dentist_id) {
        const { data: dentist } = await supabase
          .from('staff_profiles')
          .select('user_id')
          .eq('user_id', dentist_id)
          .eq('clinic_id', staff.profile.clinic_id)
          .eq('role', 'dentist')
          .single()
        if (!dentist) {
          return NextResponse.json(
            { error: 'Dentist not found or does not belong to this clinic.' },
            { status: 404 }
          )
        }
      }
      payload.dentist_id = dentist_id
    }
    if (slot_start !== undefined) payload.slot_start = slot_start || null
    if (slot_end !== undefined) payload.slot_end = slot_end || null

    const resolvedDentistId = dentist_id ?? existingLead.dentist_id
    if (slot_start && slot_end && status === 'scheduled' && resolvedDentistId) {
      const { data: conflict } = await supabase
        .from('leads')
        .select('id')
        .eq('dentist_id', resolvedDentistId)
        .eq('slot_start', slot_start)
        .neq('id', id)
        .not('status', 'in', '(cancelled,no_show)')
        .maybeSingle()
      if (conflict) {
        return NextResponse.json(
          { error: 'This slot is already booked. Choose another.' },
          { status: 409 }
        )
      }
    }

    const { data, error } = await supabase
      .from('leads')
      .update(payload)
      .eq('id', id)
      .eq('clinic_id', staff.profile.clinic_id)
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'This slot is already booked. Choose another.' },
          { status: 409 }
        )
      }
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
