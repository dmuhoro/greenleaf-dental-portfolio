type SmsProvider = 'africastalking' | 'twilio'

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

async function sendWithAfricasTalking(to: string, message: string) {
  const username = requireEnv('AFRICASTALKING_USERNAME')
  const apiKey = requireEnv('AFRICASTALKING_API_KEY')
  const url = 'https://api.africastalking.com/version1/messaging'

  const body = new URLSearchParams({
    username,
    to,
    message,
  })

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      apiKey,
    },
    body,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`AfricasTalking error: ${res.status} ${text}`)
  }
}

async function sendWithTwilio(to: string, message: string) {
  const accountSid = requireEnv('TWILIO_ACCOUNT_SID')
  const authToken = requireEnv('TWILIO_AUTH_TOKEN')
  const from = requireEnv('TWILIO_FROM_NUMBER')

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`
  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: message,
  })

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Twilio error: ${res.status} ${text}`)
  }
}

function getSmsProvider(): SmsProvider | null {
  const provider = process.env.SMS_PROVIDER?.toLowerCase()
  if (provider === 'africastalking') return 'africastalking'
  if (provider === 'twilio') return 'twilio'
  return null
}

export async function sendSms(to: string, message: string) {
  const provider = getSmsProvider()
  if (!provider) {
    throw new Error('SMS_PROVIDER is not set. Use "africastalking" or "twilio".')
  }

  if (provider === 'africastalking') {
    await sendWithAfricasTalking(to, message)
    return
  }

  await sendWithTwilio(to, message)
}

