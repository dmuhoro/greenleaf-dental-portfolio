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

const updatePatientSchema = z.object({
  full_name: z.string().trim().min(2).optional(),
  phone: z.string().trim().min(7).optional(),
  email: emailField,
  date_of_birth: dateString,
  gender: z.enum(genderValues).optional().nullable(),
  address_line1: z.string().trim().max(200).optional().or(z.literal('')),
  address_line2: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().max(100).optional().or(z.literal('')),
  postal_code: z.string().trim().max(20).optional().or(z.literal('')),
  medical_notes: z.string().trim().max(2000).optional().or(z.literal('')),
  allergies: z.string().trim().max(500).optional().or(z.literal('')),
  emergency_contact_name: z.string().trim().max(100).optional().or(z.literal('')),
  emergency_contact_phone: z.string().trim().max(20).optional().or(z.literal('')),
})

function toUpdatePayload(data: z.infer<typeof updatePatientSchema>) {
  const payload: Record<string, unknown> = {}
  if (data.full_name !== undefined) payload.full_name = data.full_name
  if (data.phone !== undefined) payload.phone = data.phone
  if (data.email !== undefined) payload.email = data.email || null
  if (data.date_of_birth !== undefined) payload.date_of_birth = data.date_of_birth || null
  if (data.gender !== undefined) payload.gender = data.gender || null
  if (data.address_line1 !== undefined) payload.address_line1 = data.address_line1 || null
  if (data.address_line2 !== undefined) payload.address_line2 = data.address_line2 || null
  if (data.city !== undefined) payload.city = data.city || null
  if (data.postal_code !== undefined) payload.postal_code = data.postal_code || null
  if (data.medical_notes !== undefined) payload.medical_notes = data.medical_notes || null
  if (data.allergies !== undefined) payload.allergies = data.allergies || null
  if (data.emergency_contact_name !== undefined)
    payload.emergency_contact_name = data.emergency_contact_name || null
  if (data.emergency_contact_phone !== undefined)
    payload.emergency_contact_phone = data.emergency_contact_phone || null
  return payload
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const idCheck = z.string().uuid().safeParse(id)
    if (!idCheck.success) {
      return NextResponse.json({ error: 'Invalid patient ID.' }, { status: 400 })
    }

    const { data, error } = await staff.supabase
      .from('patients')
      .select('*')
      .eq('id', idCheck.data)
      .eq('clinic_id', staff.profile.clinic_id)
      .single()

    if (error || !data) {
      return NextResponse.json({ error: 'Patient not found.' }, { status: 404 })
    }

    const { data: linkedLeads } = await staff.supabase
      .from('leads')
      .select('id, full_name, service, preferred_date, status, created_at')
      .eq('patient_id', idCheck.data)
      .order('created_at', { ascending: false })
      .limit(20)

    return NextResponse.json({
      data: { ...data, appointments: linkedLeads ?? [] },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load patient.' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await getAuthenticatedStaff(request)
    if (!staff) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!requireRole(staff, ['owner', 'dentist', 'receptionist'])) {
      return NextResponse.json(
        { error: 'Insufficient permissions.' },
        { status: 403 }
      )
    }

    const { id } = await params
    const idCheck = z.string().uuid().safeParse(id)
    if (!idCheck.success) {
      return NextResponse.json({ error: 'Invalid patient ID.' }, { status: 400 })
    }

    const body = await request.json()
    const parsed = updatePatientSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const payload = toUpdatePayload(parsed.data)
    if (Object.keys(payload).length === 0) {
      return NextResponse.json({ error: 'No fields to update.' }, { status: 400 })
    }

    const { data, error } = await staff.supabase
      .from('patients')
      .update(payload)
      .eq('id', idCheck.data)
      .eq('clinic_id', staff.profile.clinic_id)
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ data })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update patient.' },
      { status: 500 }
    )
  }
}
