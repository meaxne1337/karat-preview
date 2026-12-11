// Общая проверка заявки: используется и в браузере, и на сервере.
// Возвращает { ok, values, errors } — errors: { field: 'код ошибки' }.

export const CONSULT_ID = 'consult';
export const COMMENT_MAX = 1000;

export const ERROR_TEXT = {
  phone_required: 'Укажите телефон, чтобы мастер мог перезвонить.',
  phone_invalid: 'Проверьте номер: нужен российский номер из 10 цифр после +7 или 8.',
  service_required: 'Выберите услугу или вариант «Нужна консультация».',
  service_invalid: 'Выберите услугу из списка.',
  comment_too_long: `Комментарий слишком длинный: не больше ${COMMENT_MAX} символов.`,
  consent_required: 'Подтвердите согласие на обработку телефона для связи по заявке.',
};

// +7 999 123-45-67, 8 (999) 123 45 67, 9991234567 → +79991234567
export function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 10) return '+7' + digits;
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
  return null;
}

export function formatPhone(e164) {
  const d = e164.slice(2);
  return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
}

/**
 * @param {{phone?: string, service?: string, comment?: string, consent?: boolean|string}} input
 * @param {Set<string>|string[]} serviceIds — допустимые id услуг (без 'consult')
 */
export function validateLead(input, serviceIds) {
  const ids = serviceIds instanceof Set ? serviceIds : new Set(serviceIds);
  const errors = {};
  const phoneRaw = String(input?.phone ?? '').trim();
  const service = String(input?.service ?? '').trim();
  // Убираем управляющие символы, сохраняя переводы строк
  const comment = String(input?.comment ?? '')
    .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  const consent = input?.consent === true || input?.consent === 'on' || input?.consent === 'true';

  let phone = null;
  if (!phoneRaw) errors.phone = 'phone_required';
  else {
    phone = normalizePhone(phoneRaw);
    if (!phone) errors.phone = 'phone_invalid';
  }

  if (!service) errors.service = 'service_required';
  else if (service !== CONSULT_ID && !ids.has(service)) errors.service = 'service_invalid';

  if (comment.length > COMMENT_MAX) errors.comment = 'comment_too_long';
  if (!consent) errors.consent = 'consent_required';

  return {
    ok: Object.keys(errors).length === 0,
    values: { phone, service, comment },
    errors,
  };
}
