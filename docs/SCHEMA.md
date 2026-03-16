# Dental Clinic Database Schema

## Entity Relationship Overview

```
clinics
  ├── staff_profiles (user_id, clinic_id, role)
  ├── patients
  ├── appointments
  │   ├── treatments
  │   └── leads (optional, for request tracing)
  ├── invoices
  │   ├── invoice_items
  │   └── payments
  └── dentist_schedules
```

## Tables

### clinics
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| name | text | |
| address_line1 | text | |
| address_line2 | text | |
| city | text | |
| postal_code | text | |
| phone | text | |
| email | text | |
| timezone | text | default 'UTC' |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### staff_profiles
| Column | Type | Notes |
|--------|------|-------|
| user_id | uuid | PK, FK auth.users |
| clinic_id | uuid | FK clinics |
| role | text | owner, dentist, assistant, receptionist, reception |
| display_name | text | |
| permissions | jsonb | |
| created_at | timestamptz | |
| updated_at | timestamptz | |

### patients
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| clinic_id | uuid | FK clinics |
| full_name | text | |
| phone | text | |
| email | text | |
| date_of_birth | date | |
| gender | text | |
| address_line1 | text | |
| medical_notes | text | |
| medical_history | jsonb | |
| allergies | text | |
| deleted_at | timestamptz | soft delete |

### appointments
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| clinic_id | uuid | FK clinics |
| patient_id | uuid | FK patients |
| dentist_id | uuid | FK auth.users |
| lead_id | uuid | FK leads (optional) |
| start_time | timestamptz | |
| end_time | timestamptz | |
| status | text | scheduled, confirmed, arrived, in_progress, completed, cancelled, no_show |
| appointment_type | text | checkup, etc. |
| notes | text | |
| source | text | web, reception |
| deleted_at | timestamptz | soft delete |

**Unique constraint:** (dentist_id, start_time) where not cancelled/no_show

### treatments
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| appointment_id | uuid | FK appointments |
| procedure_type | text | |
| tooth_number | text | |
| notes | text | |
| cost | numeric | |
| deleted_at | timestamptz | soft delete |

### invoices
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| clinic_id | uuid | FK clinics |
| patient_id | uuid | FK patients |
| appointment_id | uuid | FK appointments |
| total_amount | numeric | |
| status | text | unpaid, partial, paid, cancelled |
| due_date | date | |
| deleted_at | timestamptz | soft delete |

### invoice_items
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| invoice_id | uuid | FK invoices |
| treatment_id | uuid | FK treatments (optional) |
| description | text | |
| quantity | numeric | |
| unit_amount | numeric | |
| total_amount | numeric | generated |

### payments
| Column | Type | Notes |
|--------|------|-------|
| id | uuid | PK |
| invoice_id | uuid | FK invoices |
| amount | numeric | |
| payment_method | text | cash, card, bank_transfer, insurance, other |
| payment_date | timestamptz | |
| reference | text | |

**Trigger:** Updates invoice status (unpaid/partial/paid) on insert/update/delete
