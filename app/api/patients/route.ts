import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { getAuthenticatedStaff, requireRole } from '@/app/lib/auth'

const genderValues = ['male', 'female', 'other', 'prefer_not_to_say'] as const

const emailField = z
  .string()
  .trim()
  .optional()
  .transform((value) => value ?? '')
  .refine(
    (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    'Invalid email address'
  )

const dateString = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val),
    'Date must be YYYY-MM-DD'
  )

const createPatientSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  phone: z.string().trim().min(7, 'Phone must be at least 7 characters'),
  email: emailField,
  date_of_birth: dateString,
  gender: z.enum(genderValues).optional(),
  address_line1: z.string().trim().max(200).optional().or(z.literal('')),
  address_line2: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  postal_code: z.string().trim().max(20).optional().or(z.literal('')),
  medical_notes: z.string().trim().max(2000).optional().or(z.literal('')),
  allergies: z.string().trim().max(500).optional().or(z.literal('')),
  emergency_contact_name: z.string().trim().max(100).optional().or(z.literal('')),
  emergency_contact_phone: z.string().trim().max(20).optional().or(z.literal('')),
})

function toInsertRow(data: z.infer<typeof createPatientSchema>, clinicId: string) {
  return {
    clinic_id: clinicId,
    full_name: data.full_name,
    phone: data.phone,
    email: data.email || null,
    date_of_birth: data.date_of_birth || null,
    gender: data.gender || null,
    address_line1: data.address_line1 || null,
    address_line2: data.address_line2 || null,
    city: data.city || null,
    postal_code: data.postal_code || null,
    medical_notes: data.medical_notes || null,
    allergies: data.allergies || null,
    emergency_contact_name: data.emergency_contact_name || null,
    emergency_contact_phone: data.emergency_contact_phone || null,
  }
}

export async function GET(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const search = request.nextUrl.searchParams.get('search')?.trim() ?? ''
    const limit = Math.min(
      parseInt(request.nextUrl.searchParams.get('limit') ?? '50', 10) || 50,
      100
    )

    let query = staff.supabase
      .from('patients')
      .select('*')
      .eq('clinic_id', staff.profile.clinic_id)
      .order('full_name', { ascending: true })
      .limit(limit)

    if (search.length >= 2) {
      query = query.or(
        `full_name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`
      )
    }

    const { data, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load patients.' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!requireRole(staff, ['owner', 'receptionist'])) {
      return NextResponse.json(
        { error: 'Insufficient permissions. Owner or reception required.' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const parsed = createPatientSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const row = toInsertRow(parsed.data, staff.profile.clinic_id)

    const { data, error } = await staff.supabase
      .from('patients')
      .insert([row])
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data }, { status: 201 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create patient.' },
      { status: 500 }
    )
  }
}
