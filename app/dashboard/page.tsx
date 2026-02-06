'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'

// ✅ TYPE DEFINITIONS - FIXES ALL ERRORS
interface Lead {
  id: string
  full_name: string
  phone: string
  email: string
  service: string
  preferred_date: string
  painLevel: number
  priority: 'RED' | 'YELLOW' | 'GREEN'
  created_at: string
}

export default function Dashboard() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [supabaseClient, setSupabaseClient] = useState<any>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const initSupabase = async () => {
      if (typeof window === 'undefined') return
      const { createClient } = await import('@supabase/supabase-js')
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      
      const client = createClient(supabaseUrl, supabaseKey)
      setSupabaseClient(client)  // ✅ FIXED: Proper type assignment
    }
    initSupabase()
  }, [])

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!supabaseClient || !mounted) return

    const fetchLeads = async () => {
      try {
        const { data, error } = await (supabaseClient as any).from('leads')
          .select('*')
          .order('created_at', { ascending: false })
        
        if (error) throw error
        setLeads((data || []) as Lead[])  // ✅ FIXED: Type assertion
      } catch (error) {
        console.error('Error fetching leads:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchLeads()
    const interval = setInterval(fetchLeads, 30000)
    return () => clearInterval(interval)
  }, [supabaseClient, mounted])

  if (!mounted) return null

  // ✅ FIXED: Typed parameters
  const getPriorityStyle = (priority: string) => {
    switch (priority) {
      case 'RED': return 'bg-red-50 border-red-500 shadow-red-200'
      case 'YELLOW': return 'bg-yellow-50 border-yellow-500 shadow-yellow-200'
      default: return 'bg-green-50 border-green-500 shadow-green-200'
    }
  }

  const getPriorityBadge = (priority: string, painLevel: number) => {
    switch (priority) {
      case 'RED': return `🔴 EMERGENCY (${painLevel}/10)`
      case 'YELLOW': return `🟡 URGENT (${painLevel}/10)`
      default: return `🟢 ROUTINE (${painLevel}/10)`
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-8 border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold bg-gradient-to-r from-teal-600 to-blue-600 bg-clip-text text-transparent">
                🦷 Green Leaf Dental Dashboard
              </h1>
              <p className="text-gray-600 mt-2">Priority leads - Call RED first</p>
            </div>
            <div className="text-2xl font-bold">
              {leads.length} {leads.length === 1 ? 'lead' : 'leads'}
            </div>
          </div>
        </div>

        {/* Priority Stats */}
        <div className="grid md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🔴</div>
            <h3 className="text-2xl font-bold text-red-600 mb-1">
              {leads.filter(l => l.priority === 'RED').length}
            </h3>
            <p className="text-gray-600">EMERGENCIES</p>
            <p className="text-sm text-red-600 font-semibold mt-1">Call NOW</p>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🟡</div>
            <h3 className="text-2xl font-bold text-yellow-600 mb-1">
              {leads.filter(l => l.priority === 'YELLOW').length}
            </h3>
            <p className="text-gray-600">URGENT</p>
            <p className="text-sm text-yellow-600 font-semibold mt-1">Call Today</p>
          </div>
          <div className="bg-white rounded-2xl p-8 shadow-xl border border-gray-200 text-center">
            <div className="text-4xl mb-2">🟢</div>
            <h3 className="text-2xl font-bold text-green-600 mb-1">
              {leads.filter(l => l.priority === 'GREEN').length}
            </h3>
            <p className="text-gray-600">ROUTINE</p>
            <p className="text-sm text-green-600 font-semibold mt-1">Next Week</p>
          </div>
        </div>

        {/* Leads List */}
        <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
          <div className="p-6 border-b border-gray-200 bg-gradient-to-r from-gray-50 to-gray-100">
            <h2 className="text-2xl font-bold text-gray-900">Latest Leads</h2>
            <p className="text-gray-600 text-sm">Auto-refreshes every 30 seconds</p>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
              <p className="mt-4 text-gray-600">Loading leads...</p>
            </div>
          ) : leads.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-6xl mb-4">📭</div>
              <h3 className="text-2xl font-bold text-gray-600 mb-2">No leads yet</h3>
              <p className="text-gray-500">Bookings will appear here automatically</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200 max-h-[70vh] overflow-y-auto">
              {leads.slice(0, 20).map((lead) => (
                <div
                  key={lead.id}
                  className={`p-6 hover:shadow-md transition-all ${getPriorityStyle(lead.priority)}`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-gradient-to-r from-teal-500 to-blue-500 rounded-2xl flex items-center justify-center text-white font-bold text-lg">
                        {lead.full_name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-gray-900">{lead.full_name}</h3>
                        <p className="text-2xl font-bold text-gray-600">{lead.phone}</p>
                      </div>
                    </div>
                    <span className={`px-4 py-2 rounded-full text-sm font-bold shadow-lg ${
                      lead.priority === 'RED' ? 'bg-red-200 text-red-800' :
                      lead.priority === 'YELLOW' ? 'bg-yellow-200 text-yellow-800' :
                      'bg-green-200 text-green-800'
                    }`}>
                      {getPriorityBadge(lead.priority, lead.painLevel)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm mb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-gray-500">🦷 Service:</span>
                      <span className="font-semibold">{lead.service}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-gray-500">📅 Date:</span>
                      <span className="font-semibold">
                        {lead.preferred_date ? new Date(lead.preferred_date).toLocaleDateString() : 'TBD'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-gray-500">📧 Email:</span>
                      <span className="font-mono text-xs">{lead.email}</span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-200">
                    <a
                      href={`tel:${lead.phone}`}
                      className="flex-1 bg-gradient-to-r from-blue-600 to-blue-700 text-white py-3 px-6 rounded-xl font-semibold text-center hover:from-blue-700 hover:to-blue-800 shadow-lg transition-all flex items-center justify-center gap-2"
                    >
                      📞 Call NOW
                    </a>
                    <a
                      href={`mailto:${lead.email}`}
                      className="flex-1 bg-gray-100 text-gray-800 py-3 px-6 rounded-xl font-semibold text-center hover:bg-gray-200 transition-all border border-gray-300"
                    >
                      ✉️ Email
                    </a>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(lead.phone)
                        alert('Phone copied!')
                      }}
                      className="bg-teal-600 text-white py-3 px-6 rounded-xl font-semibold hover:bg-teal-700 transition-all shadow-lg"
                    >
                      📋 Copy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
