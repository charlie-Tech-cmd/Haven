function resendProvider(env) {
  const apiKey = env.RESEND_API_KEY
  const from = env.HAVEN_NOTIFICATION_FROM
  return {
    name: 'resend',
    configured: Boolean(apiKey && from),
    async send({ to, subject, text }) {
      if (!apiKey || !from) {
        throw new Error('Resend notification credentials are not configured.')
      }
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text,
        }),
      })
      const body = await response.json()
      if (!response.ok) {
        throw new Error(body.message ?? 'Notification could not be sent.')
      }
      return body
    },
  }
}

function disabledProvider() {
  return {
    name: 'disabled',
    configured: false,
    async send() {
      return null
    },
  }
}

export function createNotificationProvider(env = process.env) {
  if (env.HAVEN_NOTIFICATION_PROVIDER === 'resend') {
    return resendProvider(env)
  }
  return disabledProvider()
}
