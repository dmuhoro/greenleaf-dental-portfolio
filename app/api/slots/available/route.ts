import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

const querySchema = z.object({
  dentist_id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
})

type DentistSchedule = {
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration_minutes: number
}

type Window = { start: string; end: string; duration: number }

function getDayOfWeek(dateStr: string): number {
  const d = new Date(dateStr + 'T12:00:00Z')
  return d.getUTCDay()
}

function parseTime(t: string): { h: number; m: number } {
  const [h, m] = t.split(':').map(Number)
  return { h: h ?? 0, m: m ?? 0 }
}

function timeToMinutes(t: string): number {
  const { h, m } = parseTime(t)
  return h * 60 + m
}

function* generateSlots(
  startTime: string,
  endTime: string,
  durationMinutes: number,
  dateStr: string
): Generator<{ slot_start: string; slot_end: string }> {
  let current = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)

  while (current + durationMinutes <= end) {
    const h = Math.floor(current / 60)
    const m = current % 60
    const startLocal = `${dateStr}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
    const startIso = new Date(`${startLocal}Z`).toISOString()
    const endIso = new Date(new Date(`${startLocal}Z`).getTime() + durationMinutes * 60_000).toISOString()
    yield { slot_start: startIso, slot_end: endIso }
    current += durationMinutes
  }
}

/**
 * GET /api/slots/available?dentist_id=&date=YYYY-MM-DD
 * Staff-only: returns available slots for a dentist at the staff's clinic.
 */
export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = querySchema.safeParse({
      dentist_id: request.nextUrl.searchParams.get('dentist_id'),
      date: request.nextUrl.searchParams.get('date'),
    })

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const { dentist_id, date } = parsed.data
    const clinic_id = staff.profile.clinic_id

    // Ensure dentist belongs to this clinic.
    const { data: dentist } = await staff.supabase
      .from('staff_profiles')
      .select('user_id')
      .eq('user_id', dentist_id)
      .eq('clinic_id', clinic_id)
      .eq('role', 'dentist')
      .single()

    if (!dentist) {
      return NextResponse.json({ data: [] })
    }

    const dayOfWeek = getDayOfWeek(date)

    const { data: schedules, error: schedError } = await staff.supabase
      .from('dentist_schedules')
      .select('day_of_week, start_time, end_time, slot_duration_minutes')
      .eq('dentist_id', dentist_id)
      .eq('clinic_id', clinic_id)
      .eq('day_of_week', dayOfWeek)

    if (schedError) {
      return NextResponse.json({ error: schedError.message }, { status: 400 })
    }

    const { data: override } = await staff.supabase
      .from('dentist_availability_overrides')
      .select('is_available, start_time, end_time')
      .eq('dentist_id', dentist_id)
      .eq('clinic_id', clinic_id)
      .eq('override_date', date)
      .maybeSingle()

    if (override && !override.is_available) {
      return NextResponse.json({ data: [] })
    }

    const windows: Window[] = []

    if (override?.is_available && override.start_time && override.end_time) {
      // Keep it simple for now; override duration can be added later.
      windows.push({ start: override.start_time, end: override.end_time, duration: 30 })
    } else if (schedules && schedules.length > 0) {
      for (const s of schedules as DentistSchedule[]) {
        windows.push({ start: s.start_time, end: s.end_time, duration: s.slot_duration_minutes })
      }
    }

    if (windows.length === 0) {
      return NextResponse.json({ data: [] })
    }

    const dateStart = `${date}T00:00:00.000Z`
    const dateEnd = `${date}T23:59:59.999Z`

    const { data: booked, error: bookedError } = await staff.supabase
      .from('leads')
      .select('slot_start')
      .eq('clinic_id', clinic_id)
      .eq('dentist_id', dentist_id)
      .not('slot_start', 'is', null)
      .not('status', 'in', '(cancelled,no_show)')
      .gte('slot_start', dateStart)
      .lte('slot_start', dateEnd)

    if (bookedError) {
      return NextResponse.json({ error: bookedError.message }, { status: 400 })
    }

    const bookedStarts = new Set(
      (booked ?? []).map((r) => new Date((r as { slot_start: string }).slot_start).toISOString())
    )

    const slots: { slot_start: string; slot_end: string }[] = []

    for (const w of windows) {
      for (const slot of generateSlots(w.start, w.end, w.duration, date)) {
        if (!bookedStarts.has(slot.slot_start)) {
          slots.push(slot)
        }
      }
    }

    slots.sort((a, b) => new Date(a.slot_start).getTime() - new Date(b.slot_start).getTime())

    return NextResponse.json({ data: slots })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load slots.' },
      { status: 500 }
    )
  }
}

