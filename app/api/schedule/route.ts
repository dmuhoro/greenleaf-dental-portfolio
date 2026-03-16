/**
 * GET /api/schedule
 * Daily schedule view: leads with slot_start/slot_end for the given date.
 * Clinic-scoped via RLS (staff_select_clinic_leads) and explicit clinic_id filter.
 * Query: ?date=YYYY-MM-DD (default: today), ?clinic_id= (optional, must match staff's clinic)
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff } from '@/app/lib/auth'

export type ScheduleAppointment = {
  id: string
  full_name: string
  phone: string
  service: string
  status: string
  slot_start: string
  slot_end: string
  patient_id: string | null
  dentist_id: string | null
  notes: string | null
  paid_total: number
}

export type SchedulePayload = {
  date: string
  clinic_id: string
  appointments: ScheduleAppointment[]
  total: number
}

const querySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  clinic_id: z.string().uuid().optional(),
})

function toScheduleAppointment(row: Record<string, unknown>): ScheduleAppointment {
  return {
    id: String(row.id ?? ''),
    full_name: String(row.full_name ?? ''),
    phone: String(row.phone ?? ''),
    service: String(row.service ?? ''),
    status: String(row.status ?? ''),
    slot_start: String(row.slot_start ?? ''),
    slot_end: String(row.slot_end ?? ''),
    patient_id: (row.patient_id as string) ?? null,
    dentist_id: (row.dentist_id as string) ?? null,
    notes: (row.notes as string) ?? null,
    paid_total: 0,
  }
}

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const parsed = querySchema.safeParse({
      date: request.nextUrl.searchParams.get('date') ?? undefined,
      clinic_id: request.nextUrl.searchParams.get('clinic_id') ?? undefined,
    })

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const clinicId = parsed.data.clinic_id || staff.profile.clinic_id
    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const dateStr = parsed.data.date || new Date().toISOString().slice(0, 10)
    const dayStart = `${dateStr}T00:00:00.000Z`
    const dayEnd = `${dateStr}T23:59:59.999Z`

    const { data: rows, error } = await staff.supabase
      .from('leads')
      .select('id, full_name, phone, service, status, slot_start, slot_end, patient_id, dentist_id, notes')
      .eq('clinic_id', clinicId)
      .not('slot_start', 'is', null)
      .gte('slot_start', dayStart)
      .lte('slot_start', dayEnd)
      .order('slot_start', { ascending: true })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    const appointments: ScheduleAppointment[] = (rows ?? []).map((r) =>
      toScheduleAppointment(r as Record<string, unknown>)
    )

    if (appointments.length > 0) {
      const leadIds = appointments.map((a) => a.id)
      const { data: payments } = await staff.supabase
        .from('payments')
        .select('lead_id, amount')
        .eq('clinic_id', clinicId)
        .in('lead_id', leadIds)

      const totals = new Map<string, number>()
      for (const payment of payments ?? []) {
        const leadId = (payment as { lead_id: string | null }).lead_id
        if (!leadId) continue
        const amount = Number((payment as { amount: number | string }).amount) || 0
        totals.set(leadId, (totals.get(leadId) ?? 0) + amount)
      }

      for (const apt of appointments) {
        apt.paid_total = totals.get(apt.id) ?? 0
      }
    }

    const payload: SchedulePayload = {
      date: dateStr,
      clinic_id: clinicId,
      appointments,
      total: appointments.length,
    }

    return NextResponse.json(payload)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load schedule.' },
      { status: 500 }
    )
  }
}
