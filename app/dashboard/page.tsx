'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'

// ✅ TYPE DEFINITION (THIS FIXES ALL 8 ERRORS)
interface Lead {
  id: string
  full_name: string
  phone: string
  service: string
  preferred_date: string
  created_at: string
}

export default function Dashboard() {
  const [leads, setLeads] = useState<Lead[]>([])  // ✅ TYPED ARRAY
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    
    if (!supabaseUrl || !supabaseKey) {
      setLoading(false)
      return
    }

    const supabase = createClient(supabaseUrl, supabaseKey)
    
    const fetchLeads = async () => {
      const { data, error } = await supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false })
      
      if (error) {
        console.error('Dashboard error:', error)
      } else {
        setLeads(data || [])  // ✅ TypeScript HAPPY
      }
      setLoading(false)
    }
    
    fetchLeads()
  }, [])

  if (loading) return <div className="p-8 flex justify-center">Loading dashboard...</div>

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-gray-900">Dr. Mugo Dashboard</h1>
          <a href="/" className="bg-teal-600 text-white px-6 py-2 rounded-lg hover:bg-teal-700 transition-colors">
            ← Back to Website
          </a>
        </div>

        <div className="bg-white shadow-xl rounded-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-teal-600 to-teal-700 px-8 py-6 text-white">
            <h2 className="text-2xl font-bold">Recent Appointments</h2>
            <p className="opacity-90">{leads.length} total bookings</p>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Name</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Phone</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Service</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Date</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-gray-900">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {leads.map((lead) => (  // ✅ All properties work now
                  <tr key={lead.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-medium text-gray-900">{lead.full_name}</td>
                    <td className="px-6 py-4 text-gray-700">{lead.phone}</td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 bg-teal-100 text-teal-800 text-sm rounded-full">
                        {lead.service}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-700">{lead.preferred_date}</td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {lead.created_at ? new Date(lead.created_at).toLocaleString() : 'Just now'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
