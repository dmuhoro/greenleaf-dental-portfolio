import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'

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
  clinic_id: z.string().uuid().optional(),
  dentist_id: z.string().uuid().optional(),
})

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!requireRole(staff, ['owner'])) {
      return NextResponse.json({ error: 'Forbidden: owner role required.' }, { status: 403 })
    }

    const parsed = querySchema.safeParse({
      range: request.nextUrl.searchParams.get('range') || undefined,
      clinic_id: request.nextUrl.searchParams.get('clinic_id') || undefined,
      dentist_id: request.nextUrl.searchParams.get('dentist_id') || undefined,
    })

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const clinicId = parsed.data.clinic_id || staff.profile.clinic_id
    if (clinicId !== staff.profile.clinic_id) {
      return NextResponse.json({ error: 'Access denied to this clinic.' }, { status: 403 })
    }

    const range = parsed.data.range
    const days = range === '7d' ? 7 : 30
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

    let query = staff.supabase
      .from('leads')
      .select('*')
      .eq('clinic_id', clinicId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1000)

    if (parsed.data.dentist_id) {
      query = query.eq('dentist_id', parsed.data.dentist_id)
    }

    const { data, error } = await query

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
