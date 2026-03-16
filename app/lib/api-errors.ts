type FieldErrors = Record<string, string[]>

function formatFieldErrors(fieldErrors: FieldErrors | undefined): string | null {
  if (!fieldErrors) return null
  const entries = Object.entries(fieldErrors)
    .filter(([, messages]) => Array.isArray(messages) && messages.length > 0)
    .map(([field, messages]) => `${field}: ${messages.join(', ')}`)
  if (entries.length === 0) return null
  return entries.join(' | ')
}

export function getApiErrorMessage(payload: unknown, fallback = 'Request failed.'): string {
  if (!payload) return fallback
  if (typeof payload === 'string') return payload
  if (typeof payload !== 'object') return fallback

  const error = (payload as { error?: unknown }).error
  if (!error) return fallback
  if (typeof error === 'string') return error
  if (typeof error === 'object') {
    const errorObj = error as {
      message?: string
      formErrors?: string[]
      fieldErrors?: FieldErrors
    }
    if (errorObj.message) return errorObj.message
    const fieldErrorMessage = formatFieldErrors(errorObj.fieldErrors)
    if (fieldErrorMessage) return fieldErrorMessage
    if (errorObj.formErrors && errorObj.formErrors.length > 0) {
      return errorObj.formErrors.join(', ')
    }
    return JSON.stringify(errorObj)
  }
  return fallback
}
