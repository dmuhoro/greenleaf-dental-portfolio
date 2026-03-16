import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getSupabaseClient } from '@/app/lib/supabase'
import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'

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

const bookAppointmentSchema = z.object({
  full_name: z.string().trim().min(2),
  phone: z.string().trim().min(7),
  email: emailField,
  service: z.string().trim().min(2),
  painLevel: z.number().int().min(1).max(10),
  source: z.enum(sourceValues).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  clinic_id: z.string().uuid(),
  dentist_id: z.string().uuid(),
  slot_start: z.string().datetime(),
  slot_end: z.string().datetime(),
  patient_id: z.string().uuid().optional(),
})

function getPriority(painLevel: number) {
  if (painLevel >= 8) return 'RED'
  if (painLevel >= 5) return 'YELLOW'
  return 'GREEN'
}

const WEB_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const WEB_RATE_LIMIT_MAX_REQUESTS = 12
const webBookingHits = new Map<string, { count: number; windowStart: number }>()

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

function isRateLimitedForWebBooking(request: NextRequest) {
  const now = Date.now()
  const ip = getClientIp(request)
  const current = webBookingHits.get(ip)
  if (!current || now - current.windowStart > WEB_RATE_LIMIT_WINDOW_MS) {
    webBookingHits.set(ip, { count: 1, windowStart: now })
    return false
  }
  if (current.count >= WEB_RATE_LIMIT_MAX_REQUESTS) return true
  current.count += 1
  webBookingHits.set(ip, current)
  return false
}

function isSlotInPast(slotStart: string): boolean {
  return new Date(slotStart) < new Date()
}

/**
 * POST /api/appointments
 * Book a slot for a patient. Prevents double booking via unique constraint.
 * Web: no auth, clinic_id from body. Reception: auth required, clinic_id must match staff.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = bookAppointmentSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const input = parsed.data
    const supabase = getSupabaseClient()

    const isReception = (input.source ?? 'web') === 'reception'
    const clinicId = input.clinic_id

    if (isReception) {
      const staff = await getAuthenticatedStaff(request)
      if (!staff) {
        return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
      }
      if (!requireRole(staff, ['owner', 'reception'])) {
        return NextResponse.json({ error: 'Insufficient permissions.' }, { status: 403 })
      }
      if (clinicId !== staff.profile.clinic_id) {
        return NextResponse.json({ error: 'Clinic does not match your assignment.' }, { status: 403 })
      }
    } else {
      if (isRateLimitedForWebBooking(request)) {
        return NextResponse.json(
          { error: 'Too many booking attempts. Please try again shortly.' },
          { status: 429 }
        )
      }
      const { data: clinic } = await supabase
        .from('clinics')
        .select('id')
        .eq('id', clinicId)
        .single()
      if (!clinic) {
        return NextResponse.json({ error: 'Invalid clinic ID.' }, { status: 400 })
      }
    }

    if (isSlotInPast(input.slot_start)) {
      return NextResponse.json(
        { error: 'Cannot book a slot in the past.' },
        { status: 400 }
      )
    }

    const { data: dentist } = await supabase
      .from('staff_profiles')
      .select('user_id')
      .eq('user_id', input.dentist_id)
      .eq('clinic_id', clinicId)
      .eq('role', 'dentist')
      .single()

    if (!dentist) {
      return NextResponse.json(
        { error: 'Dentist not found at this clinic.' },
        { status: 400 }
      )
    }

    const { data: existing } = await supabase
      .from('leads')
      .select('id')
      .eq('dentist_id', input.dentist_id)
      .eq('slot_start', input.slot_start)
      .not('status', 'in', '(cancelled,no_show)')
      .single()

    if (existing) {
      return NextResponse.json(
        { error: 'This slot is no longer available. It was just booked.' },
        { status: 409 }
      )
    }

    const row = {
      full_name: input.full_name,
      phone: input.phone,
      email: input.email || '',
      service: input.service,
      preferred_date: input.slot_start.slice(0, 10),
      painlevel: input.painLevel,
      priority: getPriority(input.painLevel),
      source: input.source ?? 'web',
      status: 'scheduled' as const,
      notes: input.notes || null,
      clinic_id: clinicId,
      dentist_id: input.dentist_id,
      slot_start: input.slot_start,
      slot_end: input.slot_end,
      patient_id: input.patient_id || null,
    }

    const { data, error } = await supabase
      .from('leads')
      .insert([row])
      .select('*')
      .single()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'This slot was just booked by someone else. Please choose another.' },
          { status: 409 }
        )
      }
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(
      {
        data: {
          ...data,
          painLevel: data.painlevel ?? data.painLevel,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to book appointment.' },
      { status: 500 }
    )
  }
}
