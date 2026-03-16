# Dental Clinic API Structure

## Overview

REST API for the dental clinic operating system. Multi-tenant, clinic-scoped. All staff endpoints require `Authorization: Bearer <token>`.

---

## Core Endpoints

### Schedule (Daily View)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/schedule?date=YYYY-MM-DD` | Today's appointments grouped by dentist |

### Appointments (v2)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v2/appointments?date=&dentist_id=&from=&to=` | List appointments |
| POST | `/api/v2/appointments` | Create appointment (prevents double booking) |
| GET | `/api/v2/appointments/[id]` | Get single appointment |
| PATCH | `/api/v2/appointments/[id]` | Update appointment |

### Treatments

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v2/treatments?appointment_id=` | List treatments for appointment |
| POST | `/api/v2/treatments` | Create treatment |

### Invoices

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v2/invoices?patient_id=&status=` | List invoices |
| POST | `/api/v2/invoices` | Create invoice with line items |

### Payments

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v2/payments?invoice_id=` | List payments for invoice |
| POST | `/api/v2/payments` | Record payment (auto-updates invoice status) |

### Legacy / Existing

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/leads` | List leads (request funnel) |
| POST | `/api/leads` | Create lead (web/reception) |
| PATCH | `/api/leads` | Update lead |
| GET | `/api/patients` | List patients |
| POST | `/api/patients` | Create patient |
| GET | `/api/patients/[id]` | Get patient with appointments |
| PATCH | `/api/patients/[id]` | Update patient |
| GET | `/api/clinics` | List clinics |
| GET | `/api/clinics/[id]/dentists` | List dentists |
| GET | `/api/slots/available?dentist_id=&clinic_id=&date=` | Available slots |
| POST | `/api/appointments` | Book slot (creates lead with slot) |

---

## Auth

- Staff: `Authorization: Bearer <supabase_access_token>`
- Request is scoped to staff's `clinic_id`
- Roles: owner, dentist, assistant, receptionist

---

## Multi-Tenancy

- Every record has `clinic_id`
- RLS policies enforce clinic-scoped access
- Staff can only access data for their clinic
