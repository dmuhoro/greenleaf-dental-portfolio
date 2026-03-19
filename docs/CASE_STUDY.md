# Greenleaf Dental Case Study

## Problem

Small and mid-sized clinics often operate with fragmented systems:

- phone calls for appointments
- paper or WhatsApp for follow-up
- weak daily operational visibility
- poor linkage between patient flow and revenue tracking

That creates three direct business problems:

1. missed appointments
2. slower front-desk workflow
3. weak owner visibility into what is happening day to day

## Product Direction

This product is designed as a vertical SaaS system for clinic operations.

The wedge is operational efficiency:

- bring leads into one place
- move patients through reception quickly
- turn dentist availability into bookable slots
- track status changes across the day
- connect scheduling with reminders and payments

## Architecture Summary

### Frontend
- Next.js App Router
- role-based screens for owner, dentist, and reception

### Backend
- route handlers under `app/api/`
- request validation
- auth-aware API behavior

### Data
- PostgreSQL via Supabase
- multi-tenant structure using `clinic_id`
- row-level security for clinic isolation

## Current Workflow Coverage

### Built
- online booking / lead capture
- reception intake
- dentist availability
- daily scheduling
- reminder job foundation
- basic payment ledger
- owner dashboard visibility

### In Progress / Next
- deeper invoice-to-payment linkage
- richer treatment workflow
- production-grade reminder delivery
- broader operational analytics

## Engineering Areas Demonstrated

- relational schema design
- backend API design
- auth and role handling
- full-stack feature ownership
- migration-driven database evolution
- product thinking tied to real business workflow

## Why This Matters

This is not just a UI project.

It is a systems project:

- operations
- data flow
- permissions
- business workflow
- payments
- reliability considerations

That makes it relevant for:

- backend roles
- product engineering roles
- full-stack roles
- startup/founding engineer roles
